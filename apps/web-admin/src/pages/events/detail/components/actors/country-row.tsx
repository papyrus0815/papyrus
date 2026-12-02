import { type DragEvent, Fragment, type ReactNode, useMemo } from 'react'

import {
  FiAlertTriangle,
  FiArrowDown,
  FiArrowUp,
  FiBarChart2,
  FiChevronDown,
  FiEdit2,
  FiUserPlus,
} from 'react-icons/fi'
import { MdDragIndicator } from 'react-icons/md'

import { EVENT_COUNTRY_ROLE_OPTIONS } from '@/entities/event/model'
import {
  formatObservationExact,
  formatObservationValue,
} from '@/entities/evidence/lib/format-observation'
import { type Observation } from '@/shared/api/evidence'
import { renderEmphasis } from '@/shared/lib/emphasis-markup'
import { pathKeys } from '@/shared/router'
import { confirm } from '@/shared/ui/confirm-dialog/confirm'
import { PopoverMenu, type PopoverMenuEntry } from '@/shared/ui/popover-menu'
import { shouldInterceptEntityClick } from '@/widgets/country/country-inline-modal'

import { type HeadAtTime } from '../contemporary-heads.lib'
import {
  type CountryRowData,
  countryRowKey,
  membershipPeriodLabel,
  PARTICIPATION_LABEL,
} from './actors.lib'
import {
  CountryBody,
  CountryCard,
  CountryFlag,
  CountryLink,
  CountryMetaFlow,
  CountryMetaSep,
  CountryNameLine,
  CountryNoteLine,
  CountryRoleLine,
  CountryRoleTag,
  CountryRow,
  DelegationSection,
  DragGrip,
  FigureInlineBtn,
  FigureInlineSpan,
  GhostRowBtn,
  HeadInlineGroup,
  HeadNameBtn,
  HeadQuickLinkBtn,
  HistoricalCountryName,
  MismatchNote,
  QuickSideAssignBtn,
  ReplaceCountryBtn,
  roleVisualToneOf,
  RowControls,
  RowTopBar,
  SemanticRolePill,
  SideInlineCue,
} from './actors.styles'
import { ClampedProse } from './clamped-prose'
import { type CountryPatch } from './use-actor-mutations'

const ROLE_LABEL = Object.fromEntries(
  EVENT_COUNTRY_ROLE_OPTIONS.map((option) => [option.value, option.label]),
) as Record<string, string>

export function ActorCountryRow({
  row,
  figures = [],
  side = null,
  sideOptions = [],
  groupSideId,
  replacement = null,
  contemporaryHead = null,
  contemporaryHeadTooltip,
  canQuickLinkHead = false,
  onQuickLinkHead,
  onPersonClick,
  onEditObservation,
  onAddObservation,
  readOnly = false,
  onOpenEdit,
  manageMode,
  isFirst,
  isLast,
  onCountryClick,
  onAddDelegate,
  onUpdate,
  onReplace,
  onMove,
  onRemove,
  draggable = true,
  isDragOver = false,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
  children,
}: {
  row: CountryRowData
  figures?: Observation[]
  side?: { name: string; color: string } | null
  sideOptions?: Array<{ value: string; label: string; color?: string }>
  groupSideId?: string | null
  replacement?: { id: string; name: string; isHistorical: boolean } | null
  contemporaryHead?: HeadAtTime | null
  contemporaryHeadTooltip?: string
  canQuickLinkHead?: boolean
  onQuickLinkHead?: () => void
  onPersonClick?: (personId: string) => void
  onEditObservation?: (observation: Observation) => void
  onAddObservation?: () => void
  readOnly?: boolean
  onOpenEdit: () => void
  manageMode: boolean
  isFirst: boolean
  isLast: boolean
  onCountryClick: (countryId: string) => void
  onAddDelegate?: () => void
  onUpdate: (rowKey: string, patch: CountryPatch) => void
  onReplace?: (oldRowKey: string, next: { id: string; name: string; isHistorical: boolean }) => void
  onMove: (rowKey: string, direction: -1 | 1) => void
  onRemove: (rowKey: string) => void
  draggable?: boolean
  isDragOver?: boolean
  onDragStart?: (dragEvent: DragEvent<HTMLLIElement>) => void
  onDragOver?: (dragEvent: DragEvent<HTMLLIElement>) => void
  onDragLeave?: (dragEvent: DragEvent<HTMLLIElement>) => void
  onDrop?: (dragEvent: DragEvent<HTMLLIElement>) => void
  onDragEnd?: () => void
  children?: ReactNode
}) {
  const rowKey = countryRowKey(row)
  const NameLink = row.isHistorical ? HistoricalCountryName : CountryLink
  const hasNote = Boolean(row.note && row.note.trim())
  const hasRoleDescription = Boolean(row.roleDescription?.trim())
  const period = membershipPeriodLabel(row)
  const participation =
    row.participation && row.participation !== 'FULL'
      ? PARTICIPATION_LABEL[row.participation]
      : null

  const currentRole = row.role || 'PARTICIPANT'
  const isDefaultRole = currentRole === 'PARTICIPANT'
  const roleDisplayLabel = ROLE_LABEL[currentRole] ?? currentRole
  const roleTone = roleVisualToneOf(currentRole)

  const sideImplied =
    groupSideId !== undefined && Boolean(row.sideId) && row.sideId === groupSideId
  const showSideFactTag = Boolean(side) && !sideImplied
  const showUnassignedSidePrompt = !readOnly && sideOptions.length > 1 && !row.sideId
  const historicalCue = row.isHistorical ? (row.politySpanLabel ?? '역사정체') : null
  const canDragAcrossSides = sideOptions.length > 1

  const summaryFigures = useMemo(() => figures.slice(0, 4), [figures])
  const showContemporaryHead = !children && Boolean(contemporaryHead)

  const metaSegments = useMemo(() => {
    const items: Array<{ key: string; node: ReactNode }> = []
    if (showSideFactTag && side) {
      items.push({
        key: 'side',
        node: <SideInlineCue $color={side.color}>{side.name}</SideInlineCue>,
      })
    }
    if (historicalCue) {
      items.push({
        key: 'polity',
        node: <span title="역사 국가 정체">{historicalCue}</span>,
      })
    }
    if (participation) {
      items.push({
        key: 'participation',
        node: <span>{participation}</span>,
      })
    }
    if (period) {
      items.push({
        key: 'period',
        node: (
          <span
            title={
              [row.joinReason, row.withdrawReason].filter(Boolean).join(' / ') || undefined
            }
          >
            {period}
          </span>
        ),
      })
    }
    for (const observation of summaryFigures) {
      const tooltip = [
        observation.metric.definition,
        formatObservationExact(observation),
        observation.qualifier,
        !readOnly && onEditObservation ? '클릭하여 수치 편집' : null,
      ]
        .filter(Boolean)
        .join(' — ')
      items.push({
        key: `obs-${observation.id}`,
        node:
          !readOnly && onEditObservation ? (
            <FigureInlineBtn
              type="button"
              title={tooltip}
              onClick={() => onEditObservation(observation)}
            >
              <span>{observation.metric.name}</span>
              <strong>{formatObservationValue(observation)}</strong>
            </FigureInlineBtn>
          ) : (
            <FigureInlineSpan title={tooltip}>
              <span>{observation.metric.name}</span>
              <strong>{formatObservationValue(observation)}</strong>
            </FigureInlineSpan>
          ),
      })
    }
    if (showContemporaryHead && contemporaryHead) {
      const headPrefix = contemporaryHead.title ? `당시 ${contemporaryHead.title}` : '당시 원수'
      items.push({
        key: 'contemporary-head',
        node: (
          <HeadInlineGroup title={contemporaryHeadTooltip || undefined}>
            <span>{headPrefix}</span>
            {onPersonClick ? (
              <HeadNameBtn
                type="button"
                onClick={() => onPersonClick(contemporaryHead.personId)}
              >
                {contemporaryHead.name}
              </HeadNameBtn>
            ) : (
              <span>{contemporaryHead.name}</span>
            )}
            {!readOnly && canQuickLinkHead && onQuickLinkHead && (
              <HeadQuickLinkBtn
                type="button"
                title={`‘${contemporaryHead.name}’을(를) 이 사건의 ${row.name} 소속 인물로 바로 연결`}
                onClick={onQuickLinkHead}
              >
                + 연결
              </HeadQuickLinkBtn>
            )}
          </HeadInlineGroup>
        ),
      })
    }
    return items
  }, [
    showSideFactTag,
    side,
    historicalCue,
    participation,
    period,
    row.joinReason,
    row.withdrawReason,
    row.name,
    summaryFigures,
    readOnly,
    onEditObservation,
    showContemporaryHead,
    contemporaryHead,
    contemporaryHeadTooltip,
    onPersonClick,
    canQuickLinkHead,
    onQuickLinkHead,
  ])

  const roleMenuItems = useMemo<PopoverMenuEntry[]>(() => {
    const visibleOptions = EVENT_COUNTRY_ROLE_OPTIONS.filter(
      (option) => !option.deprecated || option.value === row.role,
    )
    return [
      { type: 'section', id: 'sec-role', label: `${row.name} 역할 선택` },
      ...visibleOptions.map((option) => ({
        id: `role-${option.value}`,
        label: option.label,
        checked: option.value === currentRole,
        onSelect: () => {
          if (option.value !== currentRole) {
            onUpdate(rowKey, { role: option.value })
          }
        },
      })),
    ]
  }, [row.name, row.role, currentRole, onUpdate, rowKey])

  const sideMenuItems = useMemo<PopoverMenuEntry[]>(() => {
    if (sideOptions.length <= 1) return []
    const currentSideValue = row.sideId ?? 'none'
    return [
      { type: 'section', id: 'sec-side', label: `${row.name} 진영 배정` },
      ...sideOptions.map((option) => ({
        id: `side-${option.value}`,
        label: option.value === 'none' ? '진영 미배정' : option.label,
        checked: option.value === currentSideValue,
        onSelect: () => {
          if (option.value !== currentSideValue) {
            onUpdate(rowKey, { sideId: option.value === 'none' ? null : option.value })
          }
        },
      })),
    ]
  }, [row.name, row.sideId, sideOptions, onUpdate, rowKey])

  const handleRemoveClick = async () => {
    if (figures.length > 0) {
      const metricNames = figures
        .map((item) => item.metric.name)
        .slice(0, 3)
        .join(' · ')
      const ok = await confirm({
        title: `'${row.name}'을(를) 참여국에서 제외할까요?`,
        message: `이 나라에 기록된 수치 ${figures.length}건(${metricNames}${figures.length > 3 ? ' 외' : ''})도 함께 삭제됩니다.`,
        confirmLabel: '제외하기',
        danger: true,
      })
      if (!ok) return
    }
    onRemove(rowKey)
  }

  const combinedMenuItems = useMemo<PopoverMenuEntry[]>(() => {
    const visibleRoleOptions = EVENT_COUNTRY_ROLE_OPTIONS.filter(
      (option) => !option.deprecated || option.value === row.role,
    )
    const currentSideValue = row.sideId ?? 'none'
    return [
      {
        id: 'edit-detail',
        label: '편집 (역할 · 한 일 · 시점)',
        icon: <FiEdit2 size={13} />,
        onSelect: () => onOpenEdit(),
      },
      ...(onAddDelegate
        ? ([
            {
              id: 'add-delegate',
              label: `‘${row.name}’ 소속 인물 잇기`,
              icon: <FiUserPlus size={13} />,
              onSelect: () => onAddDelegate(),
            },
          ] as PopoverMenuEntry[])
        : []),
      ...(onAddObservation
        ? ([
            {
              id: 'add-observation',
              label: `‘${row.name}’ 수치 기록 · 추가`,
              icon: <FiBarChart2 size={13} />,
              onSelect: () => onAddObservation(),
            },
          ] as PopoverMenuEntry[])
        : []),
      { type: 'divider', id: 'div-role' },
      { type: 'section', id: 'sec-role', label: '국가 역할 변경' },
      ...visibleRoleOptions.map((option) => ({
        id: `role-${option.value}`,
        label: option.label,
        checked: option.value === currentRole,
        onSelect: () => {
          if (option.value !== currentRole) {
            onUpdate(rowKey, { role: option.value })
          }
        },
      })),
      ...(sideOptions.length > 1
        ? ([
            { type: 'divider', id: 'div-side' },
            { type: 'section', id: 'sec-side', label: '진영 배정' },
            ...sideOptions.map((option) => ({
              id: `side-${option.value}`,
              label: option.value === 'none' ? '진영 미배정' : option.label,
              checked: option.value === currentSideValue,
              onSelect: () => {
                if (option.value !== currentSideValue) {
                  onUpdate(rowKey, {
                    sideId: option.value === 'none' ? null : option.value,
                  })
                }
              },
            })),
          ] as PopoverMenuEntry[])
        : []),
      { type: 'divider', id: 'div-rm' },
      {
        id: 'remove',
        label: '참여국에서 제외',
        danger: true,
        onSelect: () => void handleRemoveClick(),
      },
    ]
  }, [
    row.role,
    row.sideId,
    row.name,
    currentRole,
    sideOptions,
    onAddDelegate,
    onAddObservation,
    onOpenEdit,
    onUpdate,
    rowKey,
    figures.length,
  ])

  return (
    <CountryRow
      $dragOver={isDragOver}
      data-manage={manageMode || undefined}
      draggable={draggable && !readOnly && (manageMode || canDragAcrossSides)}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
    >
      <CountryCard $hasDelegates={Boolean(children)}>
        <CountryBody>
          <RowTopBar>
            <CountryNameLine>
              {manageMode && !readOnly && (
                <DragGrip aria-hidden title="드래그하여 순서 변경">
                  <MdDragIndicator />
                </DragGrip>
              )}
              <NameLink
                to={pathKeys.countryDetail(row.id)}
                draggable={false}
                aria-haspopup="dialog"
                onClick={(clickEvent) => {
                  if (!shouldInterceptEntityClick(clickEvent)) return
                  clickEvent.preventDefault()
                  onCountryClick(row.id)
                }}
              >
                <CountryFlag aria-hidden $monogram={!row.flagEmoji}>
                  {row.flagEmoji || row.name.charAt(0)}
                </CountryFlag>
                {row.name}
              </NameLink>

              {!isDefaultRole &&
                (readOnly ? (
                  <CountryRoleTag $tone={roleTone}>{roleDisplayLabel}</CountryRoleTag>
                ) : (
                  <PopoverMenu
                    items={roleMenuItems}
                    align="left"
                    minWidth={170}
                    ariaLabel={`${row.name} 역할 변경`}
                    renderTrigger={({ isOpen, toggle, ref: triggerRef }) => (
                      <SemanticRolePill
                        ref={triggerRef}
                        type="button"
                        $tone={roleTone}
                        $active={isOpen}
                        title="클릭하여 역할 변경"
                        onClick={toggle}
                      >
                        <span>{roleDisplayLabel}</span>
                        <FiChevronDown aria-hidden />
                      </SemanticRolePill>
                    )}
                  />
                ))}

              {showUnassignedSidePrompt && (
                <PopoverMenu
                  items={sideMenuItems}
                  align="left"
                  minWidth={170}
                  ariaLabel={`${row.name} 진영 배정`}
                  renderTrigger={({ toggle, ref: triggerRef }) => (
                    <QuickSideAssignBtn
                      ref={triggerRef}
                      type="button"
                      title="클릭하여 소속 진영 배정"
                      onClick={toggle}
                    >
                      <span>+ 진영 배정</span>
                      <FiChevronDown size={10} aria-hidden />
                    </QuickSideAssignBtn>
                  )}
                />
              )}

              {row.existenceWarning && (
                <MismatchNote role="note" title="막지는 않습니다 — 날짜나 연결을 한번 확인해 보세요">
                  <FiAlertTriangle aria-hidden size={11} />
                  {row.existenceWarning}
                </MismatchNote>
              )}
              {row.existenceWarning && replacement && !readOnly && onReplace && (
                <ReplaceCountryBtn
                  type="button"
                  title={`역할·서술·진영을 유지한 채 ‘${replacement.name}’(으)로 바꿉니다(되돌리기 가능)`}
                  onClick={() => onReplace(rowKey, replacement)}
                >
                  → {replacement.name}(으)로 교체
                </ReplaceCountryBtn>
              )}
            </CountryNameLine>

            {!readOnly && (
              <RowControls data-pinned={manageMode || undefined}>
                {manageMode ? (
                  <>
                    <GhostRowBtn
                      type="button"
                      onClick={() => onMove(rowKey, -1)}
                      disabled={isFirst}
                      aria-label={`${row.name} 위로`}
                      title="위로 이동"
                    >
                      <FiArrowUp />
                    </GhostRowBtn>
                    <GhostRowBtn
                      type="button"
                      onClick={() => onMove(rowKey, 1)}
                      disabled={isLast}
                      aria-label={`${row.name} 아래로`}
                      title="아래로 이동"
                    >
                      <FiArrowDown />
                    </GhostRowBtn>
                  </>
                ) : (
                  <GhostRowBtn
                    type="button"
                    onClick={onOpenEdit}
                    title={`${row.name} 역할 · 한 일 · 참전 시점 편집`}
                  >
                    <FiEdit2 aria-hidden />
                    <span>편집</span>
                  </GhostRowBtn>
                )}
                <PopoverMenu
                  size="sm"
                  items={combinedMenuItems}
                  ariaLabel={`${row.name} 더보기 메뉴`}
                  title="역할 변경 · 진영 배정 · 수치 추가 · 소속 인물 잇기 · 제외"
                />
              </RowControls>
            )}
          </RowTopBar>

          {metaSegments.length > 0 && (
            <CountryMetaFlow aria-label={`${row.name} 참여 요약`}>
              {metaSegments.map((segment, index) => (
                <Fragment key={segment.key}>
                  {index > 0 && <CountryMetaSep aria-hidden>·</CountryMetaSep>}
                  {segment.node}
                </Fragment>
              ))}
            </CountryMetaFlow>
          )}

          {hasRoleDescription && (
            <CountryRoleLine $hasContent onDoubleClick={() => !readOnly && onOpenEdit()}>
              <ClampedProse measureKey={row.roleDescription ?? ''}>
                <span>{renderEmphasis(row.roleDescription ?? '')}</span>
              </ClampedProse>
            </CountryRoleLine>
          )}
          {hasNote && (
            <CountryNoteLine $hasContent onDoubleClick={() => !readOnly && onOpenEdit()}>
              <ClampedProse measureKey={row.note ?? ''}>
                <span>{renderEmphasis(row.note ?? '')}</span>
              </ClampedProse>
            </CountryNoteLine>
          )}
        </CountryBody>
      </CountryCard>

      {children && <DelegationSection>{children}</DelegationSection>}
    </CountryRow>
  )
}
