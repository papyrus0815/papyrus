/**
 * AI가 찾은 미등록 군부대·사령부(MilitaryUnit) 후보 안내.
 *
 * 정규군 군종(루프트바페·크릭스마리네)·함대(흑해 함대·연합함대)·최고사령부(OKW·스타프카)·집단군·군단·사단은
 * 조직(Organization)이 아니라 MilitaryUnit 정본에 속한다.
 * - 표기만 다른 기존 부대가 있으면 [잇기]로 바로 진영 투입 부대에 붙이고
 * - '기존 부대에서 찾기'로 전체 군부대 목록(참여국 우선 정렬)에서 골라 중복 생성을 막으며
 * - 소속 국가가 이미 확인된 부대는 원클릭으로 정본 MilitaryUnit 생성 후 진영에 바로 투입하고
 * - 세부 제원·주둔지까지 채우려면 '상세 폼으로 등록'(MilitaryUnitFormModal)을 연다.
 *
 * UI 규격: 4면 균일 1px 플랫(AI Studio 스타일) — border-left 강조선을 쓰지 않는다.
 */
import { Suspense, lazy, useMemo, useState } from 'react'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { FiPlus, FiSearch, FiShield } from 'react-icons/fi'
import styled, { css } from 'styled-components'

import { militaryUnitQueryKeys } from '@/entities/military-unit'
import type {
  EventFormAssistSideSlot,
  EventFormAssistUnmatchedMilitaryUnit,
} from '@/shared/api/ai-copilot'
import {
  type MilitaryUnit,
  type MilitaryUnitType,
  militaryUnitApi,
} from '@/shared/api/military-unit'
import { militaryUnitTypeLabelKo } from '@/shared/lib/military-unit-type-label'
import type {
  CountryPickerHistoricalOption,
  CountryPickerModernOption,
  CountryPickerPick,
} from '@/shared/ui/country-picker'
import { SelectModal, type SelectOption } from '@/shared/ui/select-modal/select-modal'
import { notify } from '@/shared/ui/toast'

import {
  InlineCountryQuickPicker,
  InlineMilitaryUnitQuickPicker,
} from './inline-entity-pickers'

const LazyMilitaryUnitFormModal = lazy(() =>
  import('@/widgets/country/country-detail/ui/military-unit-form.modal').then(
    (mod) => ({ default: mod.MilitaryUnitFormModal }),
  ),
)

const BRANCH_LABEL_KO: Record<string, string> = {
  ARMY: '육군',
  NAVY: '해군',
  AIR_FORCE: '공군',
  MARINE_CORPS: '해병대',
  COAST_GUARD: '해안경비대',
  SPACE_FORCE: '우주·전략군',
  JOINT: '합동',
  OTHER: '독립·기타',
}

const ROLE_LABEL_KO: Record<string, string> = {
  MAIN_EFFORT: '주공',
  SUPPORTING: '조공·지원',
  RESERVE: '예비',
  DEFENSE: '방어',
  OTHER: '참전',
}

function sideLabel(side: EventFormAssistSideSlot): string {
  return `${'ABCD'.indexOf(side) + 1}진영`
}

export interface LinkedMilitaryUnitTarget {
  militaryUnitId: string
  name: string
  unitType?: string | null
  branch?: string | null
  countryId?: string | null
  historicalCountryId?: string | null
  countryName?: string | null
}

export interface UnmatchedMilitaryUnitCandidatesProps {
  candidates: EventFormAssistUnmatchedMilitaryUnit[]
  defaultCountryId?: string
  defaultHistoricalCountryId?: string
  participantCountryIds?: ReadonlyArray<string>
  participantHistoricalCountryIds?: ReadonlyArray<string>
  onLinkUnit: (
    candidate: EventFormAssistUnmatchedMilitaryUnit,
    unit: LinkedMilitaryUnitTarget,
  ) => void
  onSkipUnit: (candidate: EventFormAssistUnmatchedMilitaryUnit) => void
  embedded?: boolean
  /** 모달 팝업 대신 해당 줄 아래에 인라인 부대·국가 검색을 펼친다 (AI 스튜디오 사이드바용) */
  inlineMode?: boolean
  modernCountries?: CountryPickerModernOption[]
  historicalCountries?: CountryPickerHistoricalOption[]
  eventYear?: number | null
}

export function UnmatchedMilitaryUnitCandidates({
  candidates,
  defaultCountryId,
  defaultHistoricalCountryId,
  participantCountryIds = [],
  participantHistoricalCountryIds = [],
  onLinkUnit,
  onSkipUnit,
  embedded = false,
  inlineMode = false,
  modernCountries = [],
  historicalCountries = [],
  eventYear = null,
}: UnmatchedMilitaryUnitCandidatesProps) {
  const queryClient = useQueryClient()
  const [quickCreatingKey, setQuickCreatingKey] = useState<string | null>(null)
  const [searchingFor, setSearchingFor] =
    useState<EventFormAssistUnmatchedMilitaryUnit | null>(null)
  const [modalCreatingFor, setModalCreatingFor] =
    useState<EventFormAssistUnmatchedMilitaryUnit | null>(null)
  const [inlineCountryPickKey, setInlineCountryPickKey] = useState<
    string | null
  >(null)

  const allUnitsQuery = useQuery<MilitaryUnit[]>({
    queryKey: ['military-units', 'event-assist-picker'],
    queryFn: () => militaryUnitApi.getAll({ summary: true }),
    enabled: searchingFor !== null,
    staleTime: 30_000,
  })

  const pickerOptions = useMemo<SelectOption<string>[]>(() => {
    if (!searchingFor) return []
    const units = allUnitsQuery.data ?? []
    const partCountrySet = new Set(participantCountryIds)
    const partHistSet = new Set(participantHistoricalCountryIds)

    const scored = units.map((unitItem) => {
      let rankScore = 0
      if (
        searchingFor.matchedHistoricalCountryId &&
        unitItem.historicalCountryId === searchingFor.matchedHistoricalCountryId
      ) {
        rankScore += 8
      } else if (
        searchingFor.matchedCountryId &&
        unitItem.countryId === searchingFor.matchedCountryId
      ) {
        rankScore += 6
      } else if (
        (unitItem.historicalCountryId &&
          partHistSet.has(unitItem.historicalCountryId)) ||
        (unitItem.countryId && partCountrySet.has(unitItem.countryId))
      ) {
        rankScore += 3
      }
      const countryLabel =
        unitItem.historicalCountry?.name ?? unitItem.country?.name ?? null
      const typeLabel = unitItem.unitType
        ? militaryUnitTypeLabelKo(unitItem.unitType)
        : null
      const branchLabel = unitItem.branch
        ? (BRANCH_LABEL_KO[unitItem.branch] ?? null)
        : null
      const description = [countryLabel, typeLabel, branchLabel]
        .filter(Boolean)
        .join(' · ')
      return {
        unitItem,
        rankScore,
        option: {
          value: unitItem.id,
          label: unitItem.abbreviation
            ? `${unitItem.name} (${unitItem.abbreviation})`
            : unitItem.name,
          description: description || undefined,
          group:
            rankScore >= 6
              ? `${searchingFor.countryName ?? '소속 국가'} 군부대`
              : rankScore >= 3
                ? '이 사건 참여국 군부대'
                : '전체 등록 군부대',
        } satisfies SelectOption<string>,
      }
    })

    scored.sort(
      (left, right) =>
        right.rankScore - left.rankScore ||
        left.unitItem.name.localeCompare(right.unitItem.name, 'ko'),
    )
    return scored.map((entry) => entry.option)
  }, [
    allUnitsQuery.data,
    participantCountryIds,
    participantHistoricalCountryIds,
    searchingFor,
  ])

  if (candidates.length === 0) return null

  const candidateKeyOf = (item: EventFormAssistUnmatchedMilitaryUnit) =>
    `${item.matchedHistoricalCountryId ?? item.matchedCountryId ?? ''}:${item.name}`

  const handleQuickCreateUnit = async (
    candidate: EventFormAssistUnmatchedMilitaryUnit,
    overrideCountry?: CountryPickerPick,
  ) => {
    if (quickCreatingKey) return
    const targetHistId = overrideCountry
      ? overrideCountry.isHistorical
        ? overrideCountry.id
        : null
      : candidate.matchedHistoricalCountryId || defaultHistoricalCountryId || null
    const targetModId = overrideCountry
      ? overrideCountry.isHistorical
        ? null
        : overrideCountry.id
      : candidate.matchedCountryId ||
        (!targetHistId ? defaultCountryId || null : null)
    if (!targetHistId && !targetModId) {
      setModalCreatingFor(candidate)
      return
    }

    const rowKey = candidateKeyOf(candidate)
    setQuickCreatingKey(rowKey)
    try {
      const created = await militaryUnitApi.create({
        name: candidate.name.trim(),
        abbreviation: candidate.abbreviation?.trim() || null,
        nameLocal: candidate.originalName?.trim() || null,
        unitType: (candidate.unitType as MilitaryUnitType | null) ?? null,
        branch: candidate.branch ?? null,
        countryId: targetModId,
        historicalCountryId: targetHistId,
        isActive: !targetHistId,
      })
      void queryClient.invalidateQueries({ queryKey: militaryUnitQueryKeys.all })
      void queryClient.invalidateQueries({ queryKey: ['military-units'] })
      notify.success(`'${created.name}' 군부대를 등록하고 사건에 연결했습니다.`)
      onLinkUnit(candidate, {
        militaryUnitId: created.id,
        name: created.name,
        unitType: created.unitType ?? candidate.unitType,
        branch: created.branch ?? candidate.branch,
        countryId: created.countryId ?? targetModId,
        historicalCountryId: created.historicalCountryId ?? targetHistId,
        countryName: overrideCountry?.name ?? candidate.countryName,
      })
    } catch (createError) {
      notify.error(
        createError instanceof Error
          ? createError.message
          : '군부대 빠른 등록에 실패했습니다.',
      )
    } finally {
      setQuickCreatingKey(null)
    }
  }

  return (
    <Region $embedded={embedded} role="region" aria-label="AI가 찾은 군부대·사령부">
      <Rows>
        {candidates.map((candidate) => {
          const rowKey = candidateKeyOf(candidate)
          const hasResolvedCountry = Boolean(
            candidate.matchedHistoricalCountryId || candidate.matchedCountryId,
          )
          const typeLabel = candidate.unitType
            ? militaryUnitTypeLabelKo(candidate.unitType)
            : null
          const branchLabel = candidate.branch
            ? (BRANCH_LABEL_KO[candidate.branch] ?? null)
            : null
          const roleLabel = candidate.role
            ? (ROLE_LABEL_KO[candidate.role] ?? null)
            : null
          const metaParts = [
            candidate.countryName,
            typeLabel,
            branchLabel,
            candidate.side ? sideLabel(candidate.side) : null,
            roleLabel,
          ].filter(Boolean)

          return (
            <Row key={rowKey}>
              <RowHead>
                <Category>
                  <FiShield size={11} aria-hidden="true" />
                  군부대·사령부
                </Category>
                <strong>{candidate.name}</strong>
                {candidate.originalName && (
                  <OriginalLabel>({candidate.originalName})</OriginalLabel>
                )}
                {metaParts.length > 0 && <Sub>{metaParts.join(' · ')}</Sub>}
                <SkipBtn type="button" onClick={() => onSkipUnit(candidate)}>
                  빼기
                </SkipBtn>
              </RowHead>

              {candidate.note && <Note>{candidate.note}</Note>}

              {candidate.possibleMatches.length > 0 && (
                <Matches>
                  <MatchLead>이미 등록된 군부대일 수 있음</MatchLead>
                  {candidate.possibleMatches.map((match) => {
                    const matchMeta = [
                      match.countryName,
                      match.unitType
                        ? militaryUnitTypeLabelKo(match.unitType)
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')
                    return (
                      <MatchBtn
                        key={match.militaryUnitId}
                        type="button"
                        title={`‘${candidate.name}’을(를) 기존 군부대 ‘${match.name}’에 잇습니다`}
                        onClick={() =>
                          onLinkUnit(candidate, {
                            militaryUnitId: match.militaryUnitId,
                            name: match.name,
                            unitType: match.unitType,
                            branch: match.branch,
                            countryId: match.countryId,
                            historicalCountryId: match.historicalCountryId,
                            countryName: match.countryName,
                          })
                        }
                      >
                        <strong>{match.name}</strong>
                        {matchMeta && <span>{matchMeta}</span>}
                      </MatchBtn>
                    )
                  })}
                </Matches>
              )}

              <CreateLine>
                {hasResolvedCountry ? (
                  <>
                    <TextBtn
                      type="button"
                      disabled={quickCreatingKey !== null}
                      onClick={() => void handleQuickCreateUnit(candidate)}
                    >
                      <FiPlus size={12} aria-hidden="true" />
                      {quickCreatingKey === rowKey
                        ? '등록 중…'
                        : `${candidate.countryName ? `${candidate.countryName} ` : ''}군부대로 바로 등록·연결`}
                    </TextBtn>
                    <ActionDot aria-hidden="true">·</ActionDot>
                    <SecondaryTextBtn
                      type="button"
                      onClick={() => setModalCreatingFor(candidate)}
                    >
                      상세 폼으로 등록
                    </SecondaryTextBtn>
                  </>
                ) : inlineMode &&
                  (modernCountries.length > 0 ||
                    historicalCountries.length > 0) ? (
                  <>
                    <TextBtn
                      type="button"
                      onClick={() =>
                        setInlineCountryPickKey((prev) =>
                          prev === rowKey ? null : rowKey,
                        )
                      }
                    >
                      <FiPlus size={12} aria-hidden="true" />
                      {inlineCountryPickKey === rowKey
                        ? '소속 국가 선택 접기'
                        : '소속 국가 골라 바로 등록'}
                    </TextBtn>
                    <ActionDot aria-hidden="true">·</ActionDot>
                    <SecondaryTextBtn
                      type="button"
                      onClick={() => setModalCreatingFor(candidate)}
                    >
                      상세 폼
                    </SecondaryTextBtn>
                  </>
                ) : (
                  <TextBtn
                    type="button"
                    onClick={() => setModalCreatingFor(candidate)}
                  >
                    <FiPlus size={12} aria-hidden="true" />
                    군부대로 등록·연결
                  </TextBtn>
                )}
                <ActionDot aria-hidden="true">·</ActionDot>
                <SecondaryTextBtn
                  type="button"
                  onClick={() =>
                    setSearchingFor((prev) =>
                      inlineMode && prev && candidateKeyOf(prev) === rowKey
                        ? null
                        : candidate,
                    )
                  }
                >
                  <FiSearch size={11} aria-hidden="true" />
                  {inlineMode &&
                  searchingFor &&
                  candidateKeyOf(searchingFor) === rowKey
                    ? '부대 검색 접기'
                    : candidate.possibleMatches.length > 0
                      ? '다른 기존 부대 찾기'
                      : '기존 부대에서 찾기'}
                </SecondaryTextBtn>
              </CreateLine>
              {inlineMode && inlineCountryPickKey === rowKey && (
                <InlineCountryQuickPicker
                  initialQuery={candidate.countryName ?? ''}
                  eventYear={eventYear}
                  modernCountries={modernCountries}
                  historicalCountries={historicalCountries}
                  placeholder="이 부대의 소속 국가를 선택하면 바로 생성·투입됩니다…"
                  ariaLabel={`‘${candidate.name}’ 소속 국가 선택`}
                  onSelect={(pick) => {
                    setInlineCountryPickKey(null)
                    void handleQuickCreateUnit(candidate, pick)
                  }}
                  onClose={() => setInlineCountryPickKey(null)}
                />
              )}
              {inlineMode &&
                searchingFor &&
                candidateKeyOf(searchingFor) === rowKey && (
                  <InlineMilitaryUnitQuickPicker
                    initialQuery={candidate.name}
                    options={pickerOptions}
                    isLoading={allUnitsQuery.isLoading}
                    ariaLabel={`‘${candidate.name}’ 인라인 군부대 검색`}
                    onSelect={(pickedUnitId) => {
                      const found = (allUnitsQuery.data ?? []).find(
                        (unitRow) => unitRow.id === pickedUnitId,
                      )
                      if (found) {
                        onLinkUnit(searchingFor, {
                          militaryUnitId: found.id,
                          name: found.name,
                          unitType: found.unitType ?? null,
                          branch: found.branch ?? null,
                          countryId: found.countryId ?? null,
                          historicalCountryId: found.historicalCountryId ?? null,
                          countryName:
                            found.historicalCountry?.name ??
                            found.country?.name ??
                            null,
                        })
                      }
                      setSearchingFor(null)
                    }}
                    onClose={() => setSearchingFor(null)}
                  />
                )}
            </Row>
          )
        })}
      </Rows>

      {!inlineMode && searchingFor && (
        <SelectModal<string>
          isOpen
          onClose={() => setSearchingFor(null)}
          title={`‘${searchingFor.name}’ — 기존 군부대·사령부에서 찾아 잇기`}
          options={pickerOptions}
          searchable
          searchPlaceholder="부대·사령부명, 약칭, 소속 국가로 검색…"
          isLoading={allUnitsQuery.isLoading}
          onSelect={(pickedUnitId) => {
            const found = (allUnitsQuery.data ?? []).find(
              (unitRow) => unitRow.id === pickedUnitId,
            )
            if (found) {
              onLinkUnit(searchingFor, {
                militaryUnitId: found.id,
                name: found.name,
                unitType: found.unitType ?? null,
                branch: found.branch ?? null,
                countryId: found.countryId ?? null,
                historicalCountryId: found.historicalCountryId ?? null,
                countryName:
                  found.historicalCountry?.name ?? found.country?.name ?? null,
              })
            }
            setSearchingFor(null)
          }}
        />
      )}

      {modalCreatingFor && (
        <Suspense fallback={null}>
          <LazyMilitaryUnitFormModal
            isOpen
            onClose={() => setModalCreatingFor(null)}
            defaultCountryId={
              modalCreatingFor.matchedCountryId ?? defaultCountryId ?? null
            }
            defaultHistoricalCountryId={
              modalCreatingFor.matchedHistoricalCountryId ??
              defaultHistoricalCountryId ??
              null
            }
            defaultBranch={modalCreatingFor.branch ?? null}
            initialDraft={{
              name: modalCreatingFor.name,
              nameLocal: modalCreatingFor.originalName,
              abbreviation: modalCreatingFor.abbreviation,
              unitType:
                (modalCreatingFor.unitType as MilitaryUnitType | null) ?? null,
              branch: modalCreatingFor.branch ?? null,
            }}
            onCreated={(created) => {
              const targetCandidate = modalCreatingFor
              setModalCreatingFor(null)
              onLinkUnit(targetCandidate, {
                militaryUnitId: created.id,
                name: created.name,
                unitType: created.unitType,
                branch: created.branch,
                countryId: created.countryId,
                historicalCountryId: created.historicalCountryId,
                countryName: targetCandidate.countryName,
              })
            }}
          />
        </Suspense>
      )}
    </Region>
  )
}

const Region = styled.div<{ $embedded?: boolean }>`
  margin-bottom: ${({ $embedded }) => ($embedded ? '0' : '14px')};
  padding: ${({ $embedded }) => ($embedded ? '0' : '8px 12px')};
  border-radius: ${({ $embedded }) => ($embedded ? '0' : '10px')};
  border: ${({ $embedded, theme }) =>
    $embedded
      ? 'none'
      : `1px solid ${theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.156)' : 'rgba(128, 128, 128, 0.2)'}`};
  background: ${({ $embedded, theme }) =>
    $embedded
      ? 'transparent'
      : theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.05)'
        : 'rgba(128, 128, 128, 0.025)'};
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12px;
`

const Rows = styled.div`
  display: flex;
  flex-direction: column;
`

const Row = styled.div`
  padding: 8px 0;
  display: flex;
  flex-direction: column;
  gap: 6px;

  & + & {
    border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  }
`

const RowHead = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px 8px;

  strong {
    font-size: 13px;
    font-weight: 650;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const Category = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 20px;
  padding: 0 8px;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(128, 128, 128, 0.18)'
      : 'rgba(128, 128, 128, 0.09)'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#e5e5e5' : '#1f1f1f')};
  font-size: 11px;
  font-weight: 650;
`

const OriginalLabel = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 11.5px;
`

const Sub = styled.span`
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 11.5px;
`

const textButton = css`
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
`

const SkipBtn = styled.button`
  ${textButton}
  margin-left: auto;
  height: 22px;
  padding: 0 7px;
  border-radius: 6px;
  color: ${({ theme }) => theme.colors.text.tertiary};

  &:hover {
    text-decoration: none;
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.06)'
        : 'rgba(0, 0, 0, 0.05)'};
  }
`

const TextBtn = styled.button`
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.234)'
        : 'rgba(128, 128, 128, 0.26)'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(128, 128, 128, 0.14)' : '#ffffff'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#e5e5e5' : '#1f1f1f')};
  font: inherit;
  font-size: 11.5px;
  font-weight: 650;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  transition:
    border-color 0.12s ease,
    background-color 0.12s ease;

  &:hover:not(:disabled) {
    border-color: ${({ theme }) => theme.colors.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(128, 128, 128, 0.24)' : '#f0f0f0'};
  }

  &:disabled {
    opacity: 0.6;
    cursor: wait;
  }
`

const SecondaryTextBtn = styled.button`
  ${textButton}
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const ActionDot = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 11px;
`

const Matches = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
`

const MatchLead = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 11.5px;
`

const MatchBtn = styled.button`
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.03)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 12px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  transition:
    border-color 0.12s ease,
    background-color 0.12s ease;

  strong {
    font-weight: 650;
  }

  span {
    color: ${({ theme }) => theme.colors.text.tertiary};
    font-size: 11px;
  }

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(128, 128, 128, 0.14)' : '#f0f0f0'};
  }
`

const CreateLine = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
`

const Note = styled.p`
  margin: 0;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 11.5px;
`
