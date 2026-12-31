/**
 * 선전포고 · 개전 정본 연동 섹션 (사건 상세).
 *
 * 선전포고(WarDeclaration)의 주권·헌정 정본은 **국가 상세 › 군사 › 선전포고 · 개전 원장**이 소유하며,
 * 사건(Event)은 그 전후 외교 경위·연설·각서 전달 비화를 담는 **보조 서술 문서** 역할을 맡는다
 * (조약 Treaty ↔ 사건, 선거 Election ↔ 사건과 동일한 정본 분리 원칙).
 *
 * - 정본(`event.warDeclarations`)이 연결되어 있으면: 국가 정본 원장 카드(당사국·개전 유형·개전 명분·
 *   결정 수반·내각·의회 표결·상위 전쟁·종전 강화조약)를 표시하고 인라인 정본 수정 및 국가 원장 이동을 제공한다.
 * - 아직 정본이 연결되지 않은 선전포고 사건이면: 이 사건의 날짜·당사국을 기본값으로 채워
 *   원클릭으로 국가 선전포고 정본을 생성·연결할 수 있게 안내하며, 보조 참여국 빠른 배정도 함께 지원한다.
 */
import { type DragEvent, useState } from 'react'

import { useQueryClient } from '@tanstack/react-query'
import { FiArrowRight, FiPlus } from 'react-icons/fi'
import { Link } from 'react-router-dom'
import styled from 'styled-components'

import {
  ledgerAccent,
  ledgerAccentSubtle,
  ledgerHairlineStrong,
  RADIUS,
} from '@/entities/event/ui/ledger-tokens'
import { metaText } from '@/pages/events/styles/theme'
import { eventKeys } from '@/shared/api/event-query-keys'
import { type UpdateEventDto } from '@/shared/api/events'
import {
  type WarDeclarationDto,
  warDeclarationApi,
} from '@/shared/api/war-declaration'
import { parseIsoDateParts } from '@/shared/lib/iso-date'
import { pathKeys } from '@/shared/router'
import { notify } from '@/shared/ui/toast'
import {
  type PartyPreset,
  WarDeclarationFormModal,
} from '@/widgets/country/country-detail/ui/war-declaration-form-modal'

import * as S from '../styles'
import { DevelopmentCount } from './collection-development.styles'
import { LaneAddMenu } from './lane-add-menu'
import {
  sharedEndingOf,
  WarDeclarationEnding,
  WarDeclarationList,
  WarDeclarationRow,
} from './war-declaration-row'
import { type EventDetail } from '../use-event-detail'

export type WarDeclarationRole = 'INITIATOR' | 'TARGET'

export interface WarDeclarationEntry {
  id: string
  name: string
  flagEmoji?: string | null
  role: WarDeclarationRole
  roleDescription: string | null
  note: string | null
  historical: boolean
}

interface DetailWarDeclarationProps {
  event: EventDetail
  /** 선전포고 세부 유형인가 — 역할이 아직 비어 있어도 안내와 배정 보드를 세운다 */
  expectWarDeclaration: boolean
  onCountryClick: (countryId: string) => void
  onPatch?: (patch: UpdateEventDto) => void
  onJumpToActors?: () => void
}

const ROLE_LABEL: Record<WarDeclarationRole, string> = {
  INITIATOR: '선포국',
  TARGET: '대상국',
}

export function warDeclarationEntries(event: EventDetail): WarDeclarationEntry[] {
  const pickRole = (role: unknown): WarDeclarationRole | null =>
    role === 'INITIATOR' || role === 'TARGET' ? role : null
  const entries: WarDeclarationEntry[] = []
  for (const country of event.relatedHistoricalCountries ?? []) {
    const role = pickRole(country.role)
    if (role) {
      entries.push({
        id: country.id,
        name: country.name,
        role,
        roleDescription: country.roleDescription ?? null,
        note: country.note ?? null,
        historical: true,
      })
    }
  }
  for (const country of event.relatedCountries ?? []) {
    const role = pickRole(country.role)
    if (role) {
      entries.push({
        id: country.id,
        name: country.name,
        flagEmoji: country.flagEmoji ?? null,
        role,
        roleDescription: country.roleDescription ?? null,
        note: country.note ?? null,
        historical: false,
      })
    }
  }
  return entries.sort((left, right) =>
    left.role === right.role ? 0 : left.role === 'INITIATOR' ? -1 : 1,
  )
}

function formatDeclarationDateLabel(
  startDate: string | null | undefined,
  precision: string | null | undefined,
): string {
  const parts = parseIsoDateParts(startDate ?? null)
  if (!parts) return '선전포고'
  const yearLabel =
    parts.year < 0 ? `기원전 ${Math.abs(parts.year)}년` : `${parts.year}년`
  if (precision === 'year') return yearLabel
  if (precision === 'month') return `${yearLabel} ${parts.month}월`
  return `${yearLabel} ${parts.month}월 ${parts.day}일`
}

export function DetailWarDeclaration({
  event,
  expectWarDeclaration,
  onCountryClick,
  onPatch,
  onJumpToActors,
}: DetailWarDeclarationProps) {
  const queryClient = useQueryClient()
  const canonicalRows = event.warDeclarations ?? []
  const inWarRows = event.warDeclarationsInWar ?? []
  const fromUltimatumRows = event.warDeclarationsFromUltimatum ?? []
  const isWarParentContext =
    event.type === 'WAR' ||
    (!expectWarDeclaration &&
      canonicalRows.length === 0 &&
      inWarRows.length > 0)
  const isUltimatumContext =
    !expectWarDeclaration &&
    !isWarParentContext &&
    canonicalRows.length === 0 &&
    fromUltimatumRows.length > 0
  const entries = warDeclarationEntries(event)
  const initiatorEntries = entries.filter((entry) => entry.role === 'INITIATOR')
  const targetEntries = entries.filter((entry) => entry.role === 'TARGET')
  const otherParticipants = [
    ...(event.relatedHistoricalCountries ?? [])
      .filter(
        (country) => country.role !== 'INITIATOR' && country.role !== 'TARGET',
      )
      .map((country) => ({ id: country.id, name: country.name, historical: true })),
    ...(event.relatedCountries ?? [])
      .filter(
        (country) => country.role !== 'INITIATOR' && country.role !== 'TARGET',
      )
      .map((country) => ({
        id: country.id,
        name: country.name,
        historical: false,
      })),
  ]

  const [dragCountry, setDragCountry] = useState<{
    id: string
    historical: boolean
  } | null>(null)
  const [dragOverRole, setDragOverRole] = useState<WarDeclarationRole | null>(
    null,
  )

  const [modalOpen, setModalOpen] = useState(false)
  const [editingDto, setEditingDto] = useState<WarDeclarationDto | null>(null)
  const [loadingEditId, setLoadingEditId] = useState<string | null>(null)

  const assignDeclarationRole = (
    target: { id: string; historical: boolean },
    nextRole: WarDeclarationRole | 'PARTICIPANT',
  ) => {
    if (!onPatch) return
    onPatch({
      relatedCountriesPatch: [
        {
          ...(target.historical
            ? { historicalCountryId: target.id }
            : { countryId: target.id }),
          role: nextRole,
        },
      ],
    })
  }

  const encodeDragPayload = (item: { id: string; historical: boolean }) =>
    `${item.historical ? 'h' : 'c'}:${item.id}`
  const decodeDragPayload = (
    raw: string,
  ): { id: string; historical: boolean } | null => {
    if (raw.startsWith('h:')) return { id: raw.slice(2), historical: true }
    if (raw.startsWith('c:')) return { id: raw.slice(2), historical: false }
    return null
  }

  const handleDropToRole = (
    dragEvent: DragEvent<HTMLElement>,
    targetRole: WarDeclarationRole,
  ) => {
    dragEvent.preventDefault()
    const payload =
      dragCountry ??
      decodeDragPayload(dragEvent.dataTransfer.getData('text/plain'))
    setDragCountry(null)
    setDragOverRole(null)
    if (!payload) return
    assignDeclarationRole(payload, targetRole)
  }

  const openCreateCanonical = () => {
    setEditingDto(null)
    setModalOpen(true)
  }

  const openEditCanonical = async (id: string) => {
    setLoadingEditId(id)
    try {
      const full = await warDeclarationApi.getById(id)
      setEditingDto(full)
      setModalOpen(true)
    } catch {
      notify.error('선전포고 기록을 불러오지 못했습니다.')
    } finally {
      setLoadingEditId(null)
    }
  }

  if (
    !expectWarDeclaration &&
    !isWarParentContext &&
    !isUltimatumContext &&
    canonicalRows.length === 0
  ) {
    return null
  }

  const dateLabel = formatDeclarationDateLabel(
    event.startDate,
    event.startDatePrecision,
  )
  const entriesWithContext = entries.filter((entry) =>
    Boolean(entry.roleDescription?.trim() || entry.note?.trim()),
  )

  const startParts = parseIsoDateParts(event.startDate ?? null)
  const defaultDeclaringPreset: PartyPreset | null = initiatorEntries[0]
    ? {
        id: initiatorEntries[0].id,
        name: initiatorEntries[0].name,
        flagEmoji: initiatorEntries[0].flagEmoji ?? null,
        isHistorical: initiatorEntries[0].historical,
      }
    : null
  const defaultTargetPreset: PartyPreset | null = targetEntries[0]
    ? {
        id: targetEntries[0].id,
        name: targetEntries[0].name,
        flagEmoji: targetEntries[0].flagEmoji ?? null,
        isHistorical: targetEntries[0].historical,
      }
    : null

  const inWarEnding = sharedEndingOf(inWarRows)

  if (isWarParentContext) {
    return (
      <S.Section id="war-declaration">
        <S.SectionHeaderGroup>
          <HeaderRow>
            <S.SectionHeader>
              <S.SectionTitle>개전과 참전</S.SectionTitle>
              {inWarRows.length > 0 ? (
                <DevelopmentCount>{inWarRows.length}</DevelopmentCount>
              ) : null}
            </S.SectionHeader>
            <CanonicalActions>
              <ParentWarOverviewLink
                to={`${pathKeys.events.detail(event.id)}/overview`}
              >
                전쟁 한눈에 보기 →
              </ParentWarOverviewLink>
              {onPatch ? (
                <RegisterCanonicalBtn type="button" onClick={openCreateCanonical}>
                  <FiPlus size={13} />
                  개전 기록 추가
                </RegisterCanonicalBtn>
              ) : null}
            </CanonicalActions>
          </HeaderRow>
        </S.SectionHeaderGroup>

        {inWarRows.length > 0 ? (
          <WarDeclarationList aria-label="이 전쟁의 개전과 참전 목록">
            {inWarRows.map((declaration) => (
              <WarDeclarationRow
                key={declaration.id}
                declaration={declaration}
                hideEnding={inWarEnding !== null}
                hiddenEventIds={[event.id]}
                onCountryClick={onCountryClick}
                onEdit={onPatch ? () => void openEditCanonical(declaration.id) : undefined}
                editLoading={loadingEditId === declaration.id}
              />
            ))}
            {inWarEnding ? <WarDeclarationEnding ending={inWarEnding} /> : null}
          </WarDeclarationList>
        ) : (
          <S.EmptyGuide>
            <S.EmptyGuideBody>
              <S.EmptyGuideTitle>
                누가 언제 전쟁에 들어왔나요?
              </S.EmptyGuideTitle>
              <S.EmptyGuideDesc>
                선전포고, 최후통첩, 동맹 참전, 선포 없는 기습까지 적을 수 있어요. 적어 두면 나라의 군사 기록에도 함께 보입니다.
              </S.EmptyGuideDesc>
            </S.EmptyGuideBody>
            {onPatch ? (
              <S.EmptyGuideActions>
                <S.EmptyPrimaryAction type="button" onClick={openCreateCanonical}>
                  첫 개전 기록 추가
                  <FiArrowRight aria-hidden />
                </S.EmptyPrimaryAction>
              </S.EmptyGuideActions>
            ) : null}
          </S.EmptyGuide>
        )}

        <WarDeclarationFormModal
          open={modalOpen}
          onClose={() => {
            setModalOpen(false)
            setEditingDto(null)
          }}
          editing={editingDto}
          defaultDeclaring={!editingDto ? defaultDeclaringPreset : null}
          defaultTarget={!editingDto ? defaultTargetPreset : null}
          defaultWarEvent={
            !editingDto ? { id: event.id, title: event.title } : null
          }
          defaultNarrativeEvent={null}
          onSaved={() => {
            void queryClient.invalidateQueries({
              queryKey: eventKeys.detail(event.id),
            })
          }}
        />
      </S.Section>
    )
  }

  if (isUltimatumContext) {
    return (
      <S.Section id="war-declaration">
        <S.SectionHeaderGroup>
          <HeaderRow>
            <S.SectionHeader>
              <S.SectionTitle>이 최후통첩 뒤의 개전</S.SectionTitle>
              <DevelopmentCount>{fromUltimatumRows.length}</DevelopmentCount>
            </S.SectionHeader>
          </HeaderRow>
        </S.SectionHeaderGroup>
        <WarDeclarationList aria-label="최후통첩 뒤에 이어진 개전 목록">
          {fromUltimatumRows.map((declaration) => (
            <WarDeclarationRow
              key={declaration.id}
              declaration={declaration}
              hiddenEventIds={[event.id]}
              onCountryClick={onCountryClick}
            />
          ))}
        </WarDeclarationList>
      </S.Section>
    )
  }

  return (
    <S.Section id="war-declaration">
      <S.SectionHeaderGroup>
        <HeaderRow>
          <S.SectionHeader>
            <S.SectionTitle>선전포고</S.SectionTitle>
            {canonicalRows.length > 0 ? (
              <DevelopmentCount>{canonicalRows.length}</DevelopmentCount>
            ) : entries.length > 0 ? (
              <S.SectionSubtitle>
                선포 {initiatorEntries.length}곳 → 대상 {targetEntries.length}곳
              </S.SectionSubtitle>
            ) : null}
          </S.SectionHeader>
          {onPatch && (
            <RegisterCanonicalBtn type="button" onClick={openCreateCanonical}>
              <FiPlus size={13} />
              {canonicalRows.length > 0
                ? '나라 추가'
                : '선전포고 기록 추가'}
            </RegisterCanonicalBtn>
          )}
        </HeaderRow>
      </S.SectionHeaderGroup>

      {canonicalRows.length > 0 ? (
        <WarDeclarationList aria-label="이 사건의 선전포고 목록">
          {canonicalRows.map((declaration) => (
            <WarDeclarationRow
              key={declaration.id}
              declaration={declaration}
              hiddenEventIds={[event.id, event.parentEvent?.id]}
              onCountryClick={onCountryClick}
              onEdit={onPatch ? () => void openEditCanonical(declaration.id) : undefined}
              editLoading={loadingEditId === declaration.id}
            />
          ))}
        </WarDeclarationList>
      ) : entries.length > 0 || otherParticipants.length > 0 ? (
        <DeclarationBoard role="region" aria-label="선전포고 당사국 흐름 인포그래픽">
          <DeclarationGrid>
            <DeclarationLane
              $dragOver={dragOverRole === 'INITIATOR'}
              data-declaration-lane="INITIATOR"
              onDragOver={(dragEvent) => {
                if (!onPatch) return
                dragEvent.preventDefault()
                if (dragOverRole !== 'INITIATOR') setDragOverRole('INITIATOR')
              }}
              onDragLeave={(dragEvent) => {
                if (
                  !dragEvent.currentTarget.contains(
                    dragEvent.relatedTarget as globalThis.Node | null,
                  )
                ) {
                  setDragOverRole((current) =>
                    current === 'INITIATOR' ? null : current,
                  )
                }
              }}
              onDrop={(dragEvent) => handleDropToRole(dragEvent, 'INITIATOR')}
            >
              <DeclarationLaneHead $initiator>
                <span>선포국 · 개전 주도</span>
                {initiatorEntries.length > 0 && (
                  <span>{initiatorEntries.length}곳</span>
                )}
              </DeclarationLaneHead>
              {initiatorEntries.length > 0 || onPatch ? (
                <DeclarationPillList>
                  {initiatorEntries.map((entry) => (
                    <DeclarationPill
                      key={entry.id}
                      $initiator
                      draggable={Boolean(onPatch)}
                      onDragStart={(dragEvent) => {
                        const item = {
                          id: entry.id,
                          historical: entry.historical,
                        }
                        setDragCountry(item)
                        dragEvent.dataTransfer.effectAllowed = 'move'
                        dragEvent.dataTransfer.setData(
                          'text/plain',
                          encodeDragPayload(item),
                        )
                      }}
                      onDragEnd={() => {
                        setDragCountry(null)
                        setDragOverRole(null)
                      }}
                    >
                      <DeclarationPillName
                        type="button"
                        onClick={() => onCountryClick(entry.id)}
                      >
                        {entry.flagEmoji ? `${entry.flagEmoji} ` : ''}
                        {entry.name}
                      </DeclarationPillName>
                      {onPatch && (
                        <>
                          <DeclarationPillFlip
                            type="button"
                            onClick={() =>
                              assignDeclarationRole(entry, 'TARGET')
                            }
                            data-tip="대상국으로 바꾸기"
                            aria-label={`${entry.name} 대상국으로 역할 전환`}
                          >
                            ⇄
                          </DeclarationPillFlip>
                          <DeclarationPillClear
                            type="button"
                            onClick={() =>
                              assignDeclarationRole(entry, 'PARTICIPANT')
                            }
                            data-tip="선포국에서 빼기"
                            aria-label={`${entry.name} 선포국 역할 해제`}
                          >
                            ×
                          </DeclarationPillClear>
                        </>
                      )}
                    </DeclarationPill>
                  ))}
                  {onPatch && (
                    <LaneAddMenu
                      laneLabel="선포국"
                      candidates={otherParticipants}
                      onPick={(candidate) => assignDeclarationRole(candidate, 'INITIATOR')}
                      tip="참여국을 골라 선포국으로 지정 — 나라 알약을 이 칸으로 끌어 놓아도 돼요"
                    />
                  )}
                </DeclarationPillList>
              ) : (
                <DeclarationEmpty>선포국 미지정</DeclarationEmpty>
              )}
            </DeclarationLane>

            <DeclarationArrow aria-hidden>
              <FiArrowRight size={16} />
            </DeclarationArrow>

            <DeclarationCenterNode>
              <DeclarationCenterKicker>{dateLabel}</DeclarationCenterKicker>
              <DeclarationCenterTitle>{event.title}</DeclarationCenterTitle>
            </DeclarationCenterNode>

            <DeclarationArrow aria-hidden>
              <FiArrowRight size={16} />
            </DeclarationArrow>

            <DeclarationLane
              $dragOver={dragOverRole === 'TARGET'}
              data-declaration-lane="TARGET"
              onDragOver={(dragEvent) => {
                if (!onPatch) return
                dragEvent.preventDefault()
                if (dragOverRole !== 'TARGET') setDragOverRole('TARGET')
              }}
              onDragLeave={(dragEvent) => {
                if (
                  !dragEvent.currentTarget.contains(
                    dragEvent.relatedTarget as globalThis.Node | null,
                  )
                ) {
                  setDragOverRole((current) =>
                    current === 'TARGET' ? null : current,
                  )
                }
              }}
              onDrop={(dragEvent) => handleDropToRole(dragEvent, 'TARGET')}
            >
              <DeclarationLaneHead $initiator={false}>
                <span>대상국 · 피선포</span>
                {targetEntries.length > 0 && (
                  <span>{targetEntries.length}곳</span>
                )}
              </DeclarationLaneHead>
              {targetEntries.length > 0 || onPatch ? (
                <DeclarationPillList>
                  {targetEntries.map((entry) => (
                    <DeclarationPill
                      key={entry.id}
                      $initiator={false}
                      draggable={Boolean(onPatch)}
                      onDragStart={(dragEvent) => {
                        const item = {
                          id: entry.id,
                          historical: entry.historical,
                        }
                        setDragCountry(item)
                        dragEvent.dataTransfer.effectAllowed = 'move'
                        dragEvent.dataTransfer.setData(
                          'text/plain',
                          encodeDragPayload(item),
                        )
                      }}
                      onDragEnd={() => {
                        setDragCountry(null)
                        setDragOverRole(null)
                      }}
                    >
                      <DeclarationPillName
                        type="button"
                        onClick={() => onCountryClick(entry.id)}
                      >
                        {entry.flagEmoji ? `${entry.flagEmoji} ` : ''}
                        {entry.name}
                      </DeclarationPillName>
                      {onPatch && (
                        <>
                          <DeclarationPillFlip
                            type="button"
                            onClick={() =>
                              assignDeclarationRole(entry, 'INITIATOR')
                            }
                            data-tip="선포국으로 바꾸기"
                            aria-label={`${entry.name} 선포국으로 역할 전환`}
                          >
                            ⇄
                          </DeclarationPillFlip>
                          <DeclarationPillClear
                            type="button"
                            onClick={() =>
                              assignDeclarationRole(entry, 'PARTICIPANT')
                            }
                            data-tip="대상국에서 빼기"
                            aria-label={`${entry.name} 대상국 역할 해제`}
                          >
                            ×
                          </DeclarationPillClear>
                        </>
                      )}
                    </DeclarationPill>
                  ))}
                  {onPatch && (
                    <LaneAddMenu
                      laneLabel="대상국"
                      candidates={otherParticipants}
                      onPick={(candidate) => assignDeclarationRole(candidate, 'TARGET')}
                      tip="참여국을 골라 대상국으로 지정 — 나라 알약을 이 칸으로 끌어 놓아도 돼요"
                    />
                  )}
                </DeclarationPillList>
              ) : (
                <DeclarationEmpty>대상국 미지정</DeclarationEmpty>
              )}
            </DeclarationLane>
          </DeclarationGrid>

        </DeclarationBoard>
      ) : (
        <S.EmptyGuide>
          <S.EmptyGuideBody>
            <S.EmptyGuideTitle>
              누가 누구에게 선전포고했나요?
            </S.EmptyGuideTitle>
            <S.EmptyGuideDesc>
              선포한 나라와 상대 나라, 결정한 사람, 의회 표결, 끝맺은 조약까지 적을 수 있어요. 두 나라의 군사 기록에도 함께 보입니다.
            </S.EmptyGuideDesc>
          </S.EmptyGuideBody>
          {onPatch && (
            <S.EmptyGuideActions>
              <S.EmptyPrimaryAction type="button" onClick={openCreateCanonical}>
                선전포고 기록 추가
                <FiArrowRight aria-hidden />
              </S.EmptyPrimaryAction>
              {onJumpToActors ? (
                <SecondaryJumpBtn type="button" onClick={onJumpToActors}>
                  참여 탭 열기
                </SecondaryJumpBtn>
              ) : null}
            </S.EmptyGuideActions>
          )}
        </S.EmptyGuide>
      )}

      {canonicalRows.length === 0 && entriesWithContext.length > 0 && (
        <Rows>
          {entriesWithContext.map((entry) => (
            <Row key={`${entry.role}:${entry.id}`}>
              <Head>
                <RoleTag $initiator={entry.role === 'INITIATOR'}>
                  {ROLE_LABEL[entry.role]}
                </RoleTag>
                <CountryButton
                  type="button"
                  onClick={() => onCountryClick(entry.id)}
                >
                  {entry.name}
                </CountryButton>
              </Head>
              {entry.roleDescription && (
                <ContextText>{entry.roleDescription}</ContextText>
              )}
              {entry.note && <NoteText>{entry.note}</NoteText>}
            </Row>
          ))}
        </Rows>
      )}

      <WarDeclarationFormModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false)
          setEditingDto(null)
        }}
        editing={editingDto}
        defaultDeclaring={!editingDto ? defaultDeclaringPreset : null}
        defaultTarget={!editingDto ? defaultTargetPreset : null}
        defaultWarEvent={
          !editingDto && event.parentEvent
            ? { id: event.parentEvent.id, title: event.parentEvent.title }
            : null
        }
        defaultNarrativeEvent={{
          id: event.id,
          title: event.title,
          startEra: startParts && startParts.year < 0 ? 'BC' : 'AD',
          startYear: startParts ? Math.abs(startParts.year) : null,
          startMonth:
            startParts && event.startDatePrecision !== 'year'
              ? startParts.month
              : null,
          startDay:
            startParts &&
            event.startDatePrecision !== 'year' &&
            event.startDatePrecision !== 'month'
              ? startParts.day
              : null,
        }}
        onSaved={() => {
          void queryClient.invalidateQueries({
            queryKey: eventKeys.detail(event.id),
          })
        }}
      />
    </S.Section>
  )
}

/* ───────────────────────── styles ───────────────────────── */

const buttonReset = `
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  text-align: left;
  cursor: pointer;
`

const HeaderRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
`

const RegisterCanonicalBtn = styled.button`
  ${buttonReset}
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border-radius: 7px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => ledgerAccent(theme.mode)};

  &:hover {
    background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

const SecondaryJumpBtn = styled.button`
  ${buttonReset}
  padding: 6px 10px;
  font-size: 12px;
  font-weight: 600;
  color: ${metaText};

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const CanonicalActions = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
`

const ParentWarOverviewLink = styled(Link)`
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  text-decoration: none;

  &:hover {
    text-decoration: underline;
    text-underline-offset: 2px;
  }
`

const DeclarationBoard = styled.div`
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 4px 0 8px;
  background: transparent;
`

const DeclarationGrid = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(140px, 0.85fr) auto minmax(0, 1fr);
  align-items: stretch;
  gap: 18px;

  @media (max-width: 680px) {
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
`

const DeclarationLane = styled.div<{ $dragOver?: boolean }>`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 14px;
  background: ${({ theme, $dragOver }) =>
    $dragOver ? ledgerAccentSubtle(theme.mode) : 'transparent'};
  transition: background 0.14s;
`

const DeclarationLaneHead = styled.div<{ $initiator: boolean }>`
  display: flex;
  align-items: center;
  gap: 6px;

  /* 개수는 이름 바로 옆에 옅게 */
  > span + span {
    font-weight: 600;
    opacity: 0.6;
  }
  font-size: 11.5px;
  font-weight: 700;
  color: ${({ theme, $initiator }) =>
    $initiator ? ledgerAccent(theme.mode) : theme.colors.text.secondary};
`

const DeclarationPillList = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
`

const DeclarationPill = styled.span<{ $initiator: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 0;
  height: 26px;
  padding: 0 11px;
  border-radius: ${RADIUS.PILL};
  /* 테두리 대신 옅은 면 — 선포국은 강조색, 대상국은 회청 */
  background: ${({ theme, $initiator }) =>
    $initiator
      ? ledgerAccentSubtle(theme.mode)
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.06)'
        : 'rgba(15, 23, 42, 0.045)'};
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  cursor: grab;

  /* ⇄ · × 는 올렸을 때만 — 알약이 부드럽게 늘어나며 나타난다(빈 자리를 남기지 않게) */
  > button:not(:first-child) {
    max-width: 0;
    margin-left: 0;
    overflow: hidden;
    opacity: 0;
    transition:
      max-width 0.16s,
      margin-left 0.16s,
      opacity 0.16s;
  }
  &:hover > button:not(:first-child),
  &:focus-within > button:not(:first-child) {
    max-width: 20px;
    margin-left: 6px;
    opacity: 0.75;
  }
  > button:not(:first-child):hover {
    opacity: 1;
  }
  @media (hover: none) {
    > button:not(:first-child) {
      max-width: 20px;
      margin-left: 6px;
      opacity: 0.75;
    }
  }
`

const DeclarationPillName = styled.button`
  ${buttonReset}
  font-weight: 600;
  color: inherit;

  &:hover {
    text-decoration: underline;
    text-underline-offset: 2px;
  }
`

const DeclarationPillFlip = styled.button`
  ${buttonReset}
  font-size: 11.5px;
  line-height: 1;
  color: ${metaText};
  opacity: 0.75;

  &:hover {
    opacity: 1;
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

const DeclarationPillClear = styled.button`
  ${buttonReset}
  font-size: 13px;
  line-height: 1;
  color: ${metaText};
  opacity: 0.75;

  &:hover {
    opacity: 1;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const DeclarationEmpty = styled.span`
  font-size: 12px;
  color: ${metaText};
`

const DeclarationArrow = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  align-self: center;
  color: ${metaText};
  opacity: 0.7;

  @media (max-width: 680px) {
    display: none;
  }
`

const DeclarationCenterNode = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  padding: 4px 12px;
  background: transparent;
  text-align: center;

  @media (max-width: 680px) {
    padding: 4px 8px;
    align-items: flex-start;
    text-align: left;
  }
`

const DeclarationCenterKicker = styled.span`
  font-size: 11px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
`

const DeclarationCenterTitle = styled.span`
  font-size: 12.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  line-height: 1.3;
`


const Rows = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
`

const Row = styled.li`
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 4px 0;
`

const Head = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
`

const RoleTag = styled.span<{ $initiator: boolean }>`
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme, $initiator }) =>
    $initiator ? ledgerAccent(theme.mode) : theme.colors.text.secondary};
`

const CountryButton = styled.button`
  ${buttonReset}
  font-size: 14.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};

  &:hover,
  &:focus-visible {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`

const ContextText = styled.p`
  margin: 0;
  font-size: 13px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const NoteText = styled.p`
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
  color: ${metaText};
`
