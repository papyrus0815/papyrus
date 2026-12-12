import { useMemo, useState } from 'react'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  FiCheckCircle,
  FiChevronDown,
  FiChevronUp,
  FiClock,
  FiColumns,
  FiEdit2,
  FiFileText,
  FiGitCommit,
  FiList,
  FiPlus,
  FiSearch,
  FiTrash2,
} from 'react-icons/fi'
import styled from 'styled-components'

import {
  type CreateDevWorklogInput,
  createDevWorklog,
  deleteDevWorklog,
  DEV_WORKLOG_CATEGORIES,
  DEV_WORKLOG_STATUSES,
  type DevWorklogCategory,
  devWorklogCategoryLabel,
  type DevWorklogEntry,
  devWorklogKeys,
  type DevWorklogStatus,
  devWorklogStatusLabel,
  fetchDevWorklogs,
  updateDevWorklog,
} from '@/shared/api/dev-worklog'
import { useDocumentTitle } from '@/shared/hooks/use-document-title.hook'
import { confirm } from '@/shared/ui/confirm-dialog'
import { notify } from '@/shared/ui/toast'

import { DevWorklogModal } from './dev-worklog-modal'
import rawSeedEntries from './dev-worklog.json'

const STATIC_SEED = rawSeedEntries as DevWorklogEntry[]

const NEXT_STATUS_CYCLE: Record<DevWorklogStatus, DevWorklogStatus> = {
  TODO: 'IN_PROGRESS',
  IN_PROGRESS: 'DONE',
  DONE: 'TODO',
}

export function DevWorklogPage() {
  useDocumentTitle('개발자 작업 게시판')
  const queryClient = useQueryClient()

  const { data: entries = STATIC_SEED } = useQuery({
    queryKey: devWorklogKeys.all,
    queryFn: () => fetchDevWorklogs(STATIC_SEED),
    initialData: STATIC_SEED,
    staleTime: 10_000,
  })

  const [viewMode, setViewMode] = useState<'list' | 'kanban'>('list')
  const [statusFilter, setStatusFilter] = useState<DevWorklogStatus | 'ALL'>('ALL')
  const [categoryFilter, setCategoryFilter] = useState<
    DevWorklogCategory | 'ALL'
  >('ALL')
  const [searchQuery, setSearchQuery] = useState('')
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set())
  const [modalOpen, setModalOpen] = useState(false)
  const [editingEntry, setEditingEntry] = useState<DevWorklogEntry | null>(null)

  const createMutation = useMutation({
    mutationFn: (payload: CreateDevWorklogInput) =>
      createDevWorklog(payload, entries),
    onSuccess: (created) => {
      queryClient.setQueryData<DevWorklogEntry[]>(devWorklogKeys.all, (prev) => [
        created,
        ...(prev ?? STATIC_SEED).filter((item) => item.id !== created.id),
      ])
      setModalOpen(false)
      setEditingEntry(null)
      notify.success('작업 게시판에 새 항목을 기록했습니다')
    },
  })

  const updateMutation = useMutation({
    mutationFn: ({
      entryId,
      patch,
    }: {
      entryId: string
      patch: CreateDevWorklogInput | { status: DevWorklogStatus }
    }) => updateDevWorklog(entryId, patch, entries),
    onSuccess: (updated) => {
      queryClient.setQueryData<DevWorklogEntry[]>(devWorklogKeys.all, (prev) =>
        (prev ?? STATIC_SEED).map((item) =>
          item.id === updated.id ? updated : item,
        ),
      )
      setModalOpen(false)
      setEditingEntry(null)
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (entryId: string) => deleteDevWorklog(entryId, entries),
    onSuccess: (_, removedId) => {
      queryClient.setQueryData<DevWorklogEntry[]>(devWorklogKeys.all, (prev) =>
        (prev ?? STATIC_SEED).filter((item) => item.id !== removedId),
      )
      notify.success('작업 항목을 삭제했습니다')
    },
  })

  const counts = useMemo(() => {
    let done = 0
    let inProgress = 0
    let todo = 0
    for (const item of entries) {
      if (item.status === 'DONE') done += 1
      else if (item.status === 'IN_PROGRESS') inProgress += 1
      else todo += 1
    }
    return { total: entries.length, done, inProgress, todo }
  }, [entries])

  const filteredEntries = useMemo(() => {
    const trimmedSearch = searchQuery.trim().toLowerCase()
    return entries.filter((item) => {
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) {
        return false
      }
      if (!trimmedSearch) return true
      const haystack = [
        item.title,
        item.summary,
        ...(item.details ?? []),
        ...(item.files ?? []),
        item.commit ?? '',
        item.author ?? '',
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(trimmedSearch)
    })
  }, [entries, statusFilter, categoryFilter, searchQuery])

  const groupedByDate = useMemo(() => {
    const groups = new Map<string, DevWorklogEntry[]>()
    for (const item of filteredEntries) {
      const dateKey = item.date || '날짜 미지정'
      const bucket = groups.get(dateKey) ?? []
      bucket.push(item)
      groups.set(dateKey, bucket)
    }
    return [...groups.entries()].sort(([leftDate], [rightDate]) =>
      rightDate.localeCompare(leftDate),
    )
  }, [filteredEntries])

  const toggleCollapse = (entryId: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev)
      if (next.has(entryId)) next.delete(entryId)
      else next.add(entryId)
      return next
    })
  }

  const handleRemove = async (item: DevWorklogEntry) => {
    const ok = await confirm({
      title: '작업 항목 삭제',
      message: `‘${item.title}’ 항목을 작업 게시판에서 지울까요?`,
      confirmLabel: '삭제',
      danger: true,
    })
    if (!ok) return
    await deleteMutation.mutateAsync(item.id)
  }

  const renderPostCard = (item: DevWorklogEntry, compact = false) => {
    const isCollapsed = collapsedIds.has(item.id)
    const hasDetails =
      (item.details?.length ?? 0) > 0 || (item.files?.length ?? 0) > 0

    return (
      <PostCard key={item.id} data-status={item.status}>
        <PostHeader>
          <PostMetaLeft>
            <StatusPill
              type="button"
              $status={item.status}
              title="클릭하여 상태 전환 (예정 → 진행 중 → 완료)"
              onClick={() =>
                updateMutation.mutate({
                  entryId: item.id,
                  patch: { status: NEXT_STATUS_CYCLE[item.status] },
                })
              }
            >
              {item.status === 'DONE' ? (
                <FiCheckCircle size={11.5} aria-hidden />
              ) : (
                <FiClock size={11.5} aria-hidden />
              )}
              <span>{devWorklogStatusLabel(item.status)}</span>
            </StatusPill>
            <CategoryBadge>
              {devWorklogCategoryLabel(item.category)}
            </CategoryBadge>
            {compact ? <DateChip>{item.date}</DateChip> : null}
            {item.commit ? (
              <CommitBadge title="관련 Git 커밋">
                <FiGitCommit size={11} aria-hidden />
                <code>{item.commit}</code>
              </CommitBadge>
            ) : null}
            {item.author ? <AuthorText>{item.author}</AuthorText> : null}
          </PostMetaLeft>

          <PostActions>
            {hasDetails && (
              <IconActionBtn
                type="button"
                aria-expanded={!isCollapsed}
                aria-label={isCollapsed ? '세부 내역 펼치기' : '세부 내역 접기'}
                onClick={() => toggleCollapse(item.id)}
              >
                {isCollapsed ? (
                  <FiChevronDown size={14} />
                ) : (
                  <FiChevronUp size={14} />
                )}
              </IconActionBtn>
            )}
            <IconActionBtn
              type="button"
              aria-label={`‘${item.title}’ 수정`}
              onClick={() => {
                setEditingEntry(item)
                setModalOpen(true)
              }}
            >
              <FiEdit2 size={13} />
            </IconActionBtn>
            <IconActionBtn
              type="button"
              aria-label={`‘${item.title}’ 삭제`}
              onClick={() => void handleRemove(item)}
            >
              <FiTrash2 size={13} />
            </IconActionBtn>
          </PostActions>
        </PostHeader>

        <PostTitle>{item.title}</PostTitle>
        <PostSummary>{item.summary}</PostSummary>

        {!isCollapsed && hasDetails && (
          <PostDetailsBox>
            {item.details && item.details.length > 0 && (
              <DetailBulletList>
                {item.details.map((detailLine, idx) => (
                  <li key={`${item.id}-d-${idx}`}>{detailLine}</li>
                ))}
              </DetailBulletList>
            )}
            {item.files && item.files.length > 0 && (
              <FilesRow aria-label="관련 파일 경로">
                {item.files.map((filePath) => (
                  <FileChip key={filePath} title={filePath}>
                    <FiFileText size={11} aria-hidden />
                    <span>{filePath}</span>
                  </FileChip>
                ))}
              </FilesRow>
            )}
          </PostDetailsBox>
        )}
      </PostCard>
    )
  }

  return (
    <PageShell id="main-content">
      <InnerContainer>
        <HeroBar>
          <HeroTitles>
            <h1>개발자 작업 게시판</h1>
            <p>
              완료한 구현·개선 이력과 진행 중 작업·백로그를 한곳에 기록합니다.
              저장소 정본(<code>dev-worklog.json</code>)과 동기화되어 에이전트와
              개발자가 함께 참조합니다.
            </p>
          </HeroTitles>
          <HeroActions>
            <PrimaryAddBtn
              type="button"
              onClick={() => {
                setEditingEntry(null)
                setModalOpen(true)
              }}
            >
              <FiPlus size={14} aria-hidden />
              <span>새 작업 기록</span>
            </PrimaryAddBtn>
          </HeroActions>
        </HeroBar>

        <StatsRow role="group" aria-label="작업 상태별 요약">
          <StatCard
            type="button"
            $active={statusFilter === 'ALL'}
            onClick={() => setStatusFilter('ALL')}
          >
            <span>전체 기록</span>
            <strong>{counts.total}</strong>
          </StatCard>
          <StatCard
            type="button"
            $active={statusFilter === 'DONE'}
            onClick={() =>
              setStatusFilter((prev) => (prev === 'DONE' ? 'ALL' : 'DONE'))
            }
          >
            <span>완료됨</span>
            <strong>{counts.done}</strong>
          </StatCard>
          <StatCard
            type="button"
            $active={statusFilter === 'IN_PROGRESS'}
            onClick={() =>
              setStatusFilter((prev) =>
                prev === 'IN_PROGRESS' ? 'ALL' : 'IN_PROGRESS',
              )
            }
          >
            <span>진행 중</span>
            <strong>{counts.inProgress}</strong>
          </StatCard>
          <StatCard
            type="button"
            $active={statusFilter === 'TODO'}
            onClick={() =>
              setStatusFilter((prev) => (prev === 'TODO' ? 'ALL' : 'TODO'))
            }
          >
            <span>예정 · 백로그</span>
            <strong>{counts.todo}</strong>
          </StatCard>
        </StatsRow>

        <Toolbar>
          <SearchBox>
            <FiSearch size={14} aria-hidden />
            <input
              type="search"
              value={searchQuery}
              onChange={(changeEvt) => setSearchQuery(changeEvt.target.value)}
              placeholder="작업 제목 · 요약 · 세부 내역 · 파일 경로 · 커밋 검색…"
              aria-label="작업 내역 검색"
            />
          </SearchBox>

          <ViewSwitch role="group" aria-label="게시판 보기 방식">
            <ViewBtn
              type="button"
              $active={viewMode === 'list'}
              onClick={() => setViewMode('list')}
            >
              <FiList size={13} aria-hidden />
              <span>게시판</span>
            </ViewBtn>
            <ViewBtn
              type="button"
              $active={viewMode === 'kanban'}
              onClick={() => setViewMode('kanban')}
            >
              <FiColumns size={13} aria-hidden />
              <span>칸반</span>
            </ViewBtn>
          </ViewSwitch>
        </Toolbar>

        <CategoryBar role="group" aria-label="도메인 분류 필터">
          <CategoryFilterChip
            type="button"
            $active={categoryFilter === 'ALL'}
            onClick={() => setCategoryFilter('ALL')}
          >
            전체 도메인
          </CategoryFilterChip>
          {DEV_WORKLOG_CATEGORIES.map((cat) => (
            <CategoryFilterChip
              key={cat.value}
              type="button"
              $active={categoryFilter === cat.value}
              onClick={() =>
                setCategoryFilter((prev) =>
                  prev === cat.value ? 'ALL' : cat.value,
                )
              }
            >
              {cat.label}
            </CategoryFilterChip>
          ))}
        </CategoryBar>

        {filteredEntries.length === 0 ? (
          <EmptyBox>
            <strong>조건에 맞는 작업 내역이 없습니다</strong>
            <span>검색어나 필터를 초기화하거나 새 작업 기록을 추가해 보세요.</span>
          </EmptyBox>
        ) : viewMode === 'list' ? (
          <DateGroups>
            {groupedByDate.map(([dateLabel, items]) => (
              <DateSection key={dateLabel} aria-label={`${dateLabel} 작업 목록`}>
                <DateHeading>
                  <strong>{dateLabel}</strong>
                  <span>{items.length}건</span>
                </DateHeading>
                <PostStack>
                  {items.map((item) => renderPostCard(item, false))}
                </PostStack>
              </DateSection>
            ))}
          </DateGroups>
        ) : (
          <KanbanGrid>
            {([...DEV_WORKLOG_STATUSES].reverse()).map((col) => {
              const columnItems = filteredEntries.filter(
                (item) => item.status === col.value,
              )
              return (
                <KanbanColumn key={col.value} aria-label={col.label}>
                  <KanbanHead>
                    <strong>{col.label}</strong>
                    <span>{columnItems.length}</span>
                  </KanbanHead>
                  <PostStack>
                    {columnItems.map((item) => renderPostCard(item, true))}
                  </PostStack>
                </KanbanColumn>
              )
            })}
          </KanbanGrid>
        )}
      </InnerContainer>

      <DevWorklogModal
        isOpen={modalOpen}
        initial={editingEntry}
        saving={createMutation.isPending || updateMutation.isPending}
        onClose={() => {
          setModalOpen(false)
          setEditingEntry(null)
        }}
        onSave={(payload) => {
          if (editingEntry) {
            updateMutation.mutate({
              entryId: editingEntry.id,
              patch: payload,
            })
            notify.success('작업 내역을 수정했습니다')
          } else {
            createMutation.mutate(payload)
          }
        }}
      />
    </PageShell>
  )
}

const PageShell = styled.main`
  min-height: 100vh;
  background: ${({ theme }) => theme.colors.background};
  color: ${({ theme }) => theme.colors.text.primary};
`

const InnerContainer = styled.div`
  max-width: 1120px;
  margin: 0 auto;
  padding: 32px clamp(20px, 3vw, 40px) 64px;
  display: flex;
  flex-direction: column;
  gap: 18px;
`

const HeroBar = styled.header`
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px 20px;
`

const HeroTitles = styled.div`
  display: flex;
  flex-direction: column;
  gap: 5px;
  max-width: 720px;

  h1 {
    margin: 0;
    font-size: 22px;
    font-weight: 750;
    letter-spacing: -0.015em;
    color: ${({ theme }) => theme.colors.text.primary};
  }

  p {
    margin: 0;
    font-size: 13px;
    line-height: 1.55;
    color: ${({ theme }) => theme.colors.text.secondary};
  }

  code {
    padding: 1px 5px;
    border-radius: 4px;
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(15, 23, 42, 0.06)'};
    font-size: 12px;
  }
`

const HeroActions = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
`

const PrimaryAddBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 36px;
  padding: 0 15px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) => theme.colors.text.primary};
  color: ${({ theme }) => theme.colors.background};
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
`

const StatsRow = styled.div`
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;

  @media (max-width: 680px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
`

const StatCard = styled.button<{ $active: boolean }>`
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid
    ${({ $active, theme }) =>
      $active ? theme.colors.text.primary : theme.colors.border.default};
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(15, 23, 42, 0.05)'
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.02)'
        : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  cursor: pointer;
  text-align: left;

  span {
    font-size: 12.5px;
    font-weight: 600;
    color: ${({ theme }) => theme.colors.text.secondary};
  }

  strong {
    font-size: 20px;
    font-weight: 750;
    font-variant-numeric: tabular-nums;
  }
`

const Toolbar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
`

const SearchBox = styled.div`
  flex: 1 1 280px;
  display: flex;
  align-items: center;
  gap: 8px;
  height: 36px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.025)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.tertiary};

  input {
    flex: 1;
    border: none;
    outline: none;
    background: transparent;
    color: ${({ theme }) => theme.colors.text.primary};
    font: inherit;
    font-size: 13px;
  }
`

const ViewSwitch = styled.div`
  display: inline-flex;
  padding: 3px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.025)' : '#f8fafc'};
`

const ViewBtn = styled.button<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 11px;
  border: none;
  border-radius: 6px;
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.14)'
        : '#ffffff'
      : 'transparent'};
  color: ${({ $active, theme }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;
`

const CategoryBar = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

const CategoryFilterChip = styled.button<{ $active: boolean }>`
  height: 28px;
  padding: 0 11px;
  border-radius: 999px;
  border: 1px solid
    ${({ $active, theme }) =>
      $active ? theme.colors.text.primary : theme.colors.border.default};
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.12)'
        : 'rgba(15, 23, 42, 0.07)'
      : 'transparent'};
  color: ${({ $active, theme }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
`

const DateGroups = styled.div`
  display: flex;
  flex-direction: column;
  gap: 24px;
`

const DateSection = styled.section`
  display: flex;
  flex-direction: column;
  gap: 10px;
`

const DateHeading = styled.div`
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding-bottom: 6px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};

  strong {
    font-size: 14px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  span {
    font-size: 12px;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

const PostStack = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`

const PostCard = styled.article`
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px 16px;
  border-radius: 10px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.02)' : '#ffffff'};
`

const PostHeader = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
`

const PostMetaLeft = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
`

const StatusPill = styled.button<{ $status: DevWorklogStatus }>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid
    ${({ $status, theme }) =>
      $status === 'DONE'
        ? theme.mode === 'dark'
          ? 'rgba(52, 211, 153, 0.35)'
          : 'rgba(16, 185, 129, 0.32)'
        : $status === 'IN_PROGRESS'
          ? theme.mode === 'dark'
            ? 'rgba(96, 165, 250, 0.4)'
            : 'rgba(37, 99, 235, 0.32)'
          : theme.colors.border.default};
  background: ${({ $status, theme }) =>
    $status === 'DONE'
      ? theme.mode === 'dark'
        ? 'rgba(16, 185, 129, 0.14)'
        : 'rgba(16, 185, 129, 0.08)'
      : $status === 'IN_PROGRESS'
        ? theme.mode === 'dark'
          ? 'rgba(37, 99, 235, 0.16)'
          : 'rgba(37, 99, 235, 0.08)'
        : 'transparent'};
  color: ${({ $status, theme }) =>
    $status === 'DONE'
      ? theme.mode === 'dark'
        ? '#6ee7b7'
        : '#047857'
      : $status === 'IN_PROGRESS'
        ? theme.mode === 'dark'
          ? '#93c5fd'
          : '#1d4ed8'
        : theme.colors.text.secondary};
  font: inherit;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
`

const CategoryBadge = styled.span`
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  font-size: 11px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const DateChip = styled.span`
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const CommitBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 22px;
  padding: 0 7px;
  border-radius: 5px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.06)'
      : 'rgba(15, 23, 42, 0.05)'};
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 11px;

  code {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }
`

const AuthorText = styled.span`
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const PostActions = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 2px;
`

const IconActionBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.06)'
        : 'rgba(15, 23, 42, 0.05)'};
  }
`

const PostTitle = styled.h2`
  margin: 0;
  font-size: 15.5px;
  font-weight: 700;
  line-height: 1.4;
  color: ${({ theme }) => theme.colors.text.primary};
`

const PostSummary = styled.p`
  margin: 0;
  font-size: 13px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const PostDetailsBox = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 2px;
  padding-top: 8px;
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};
`

const DetailBulletList = styled.ul`
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12.5px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const FilesRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
`

const FileChip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
  padding: 2px 7px;
  border-radius: 5px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.03)'
      : 'rgba(15, 23, 42, 0.025)'};
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`

const KanbanGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
  align-items: flex-start;

  @media (max-width: 920px) {
    grid-template-columns: 1fr;
  }
`

const KanbanColumn = styled.section`
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border-radius: 10px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.015)' : '#f8fafc'};
`

const KanbanHead = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 2px 6px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};

  strong {
    font-size: 13px;
    font-weight: 700;
  }

  span {
    font-size: 12px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

const EmptyBox = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 48px 20px;
  border-radius: 10px;
  border: 1px dashed ${({ theme }) => theme.colors.border.default};
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 13px;

  strong {
    font-size: 14px;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`
