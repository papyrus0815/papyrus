import { useState } from 'react'

import { FiArrowRight, FiChevronDown, FiChevronUp } from 'react-icons/fi'
import styled from 'styled-components'

import { ledgerAccent, RADIUS } from '@/entities/event/ui/ledger-tokens'
import { type UpdateEventDto } from '@/shared/api/events'

import {
  type MilitaryDetailsShape,
  buildMilitaryPatch,
  getMilitary,
} from '../military-edit'
import * as S from '../styles'
import { type EventDetail } from '../use-event-detail'
import { InlineSelect, InlineText } from './inline'
import { MODULE_COLOR } from './module-colors'
import { ModuleRemoveAction } from './module-remove-action'

interface ModuleMilitaryDetailsProps {
  event: EventDetail
  onPatch: (patch: UpdateEventDto) => void
  onJumpToTerritory?: () => void
}

/* 정규화 enum — 서버 ConflictTypeDto / CombatTypeDto와 1:1(대문자 값 그대로 저장). */
const CONFLICT_TYPES: Array<{ value: string; label: string }> = [
  { value: 'BATTLE', label: '전투' },
  { value: 'WAR', label: '전쟁' },
  { value: 'SIEGE', label: '공성' },
  { value: 'CAMPAIGN', label: '원정' },
  { value: 'SKIRMISH', label: '소규모 전투' },
]

const COMBAT_TYPES: Array<{ value: string; label: string }> = [
  { value: 'LAND', label: '지상' },
  { value: 'NAVAL', label: '해상' },
  { value: 'AIR', label: '공중' },
  { value: 'AMPHIBIOUS', label: '상륙' },
  { value: 'COMBINED', label: '합동' },
]

const DOCTRINE_OVERLAP_KEYS: ReadonlySet<keyof MilitaryDetailsShape> = new Set([
  'objective',
  'strategy',
  'tactics',
])

const TEXT_FIELDS: Array<{ key: keyof MilitaryDetailsShape; label: string }> = [
  { key: 'objective', label: '작전 목적' },
  { key: 'tactics', label: '주요 전술' },
  { key: 'strategy', label: '전체 전략' },
  { key: 'outcome', label: '작전 결과' },
  { key: 'territoryChanges', label: '전선 · 영토 요약' },
  { key: 'treaty', label: '강화 · 조약 요약' },
  { key: 'strategicImpact', label: '군사 · 전략적 영향' },
]

/**
 * 작전 정보 — 정규화 militaryEvent.militaryDetails의 편집 가능 뷰.
 * 분쟁 유형(select)·전투 유형(토글 칩)·텍스트 필드. 전쟁 비용은 Event 컬럼이라 별도 patch.
 */
export function ModuleMilitaryDetails({
  event,
  onPatch,
  onJumpToTerritory,
}: ModuleMilitaryDetailsProps) {
  const md = getMilitary(event).militaryDetails ?? {}
  const combatTypes = md.combatTypes ?? []

  const updateDetails = (patch: Partial<MilitaryDetailsShape>) => {
    onPatch(
      buildMilitaryPatch(event, (current) => ({ ...(current ?? {}), ...patch })),
    )
  }

  const toggleCombatType = (value: string) => {
    const next = combatTypes.includes(value)
      ? combatTypes.filter((combatItem) => combatItem !== value)
      : [...combatTypes, value]
    updateDetails({ combatTypes: next })
  }

  const warCost = typeof event.warCost === 'string' ? event.warCost : ''

  /**
   * 분쟁 유형 — 사건 형식(WAR·BATTLE…)과 같은 말이면 줄을 세우지 않는다. 내용 있는 작전 정보 5건이 모두
   * 형식과 같은 값('전쟁')을 한 번 더 적고 있었다. 형식과 **다를 때만**(전쟁 사건의 공성 국면 등) 보인다.
   */
  const typeIsConflict = CONFLICT_TYPES.some((type) => type.value === event.type)
  const showConflictType = md.conflictType ? md.conflictType !== event.type : !typeIsConflict

  /**
   * 빈 칸은 접는다 — 내용 없는 작전 정보(이집트 원정)는 '입력'·'선택' 자리표시 13개가 414px을 먹었다.
   * 채운 줄만 보이고, 빈 줄은 '비어 있는 항목 N개'를 눌러야 열린다. 전부 비었으면 안내 한 줄 + '항목 채우기'.
   */
  const hasComparisonSides = (event.sides?.length ?? 0) >= 2
  /* 양측 진영이 있을 때는 진영별 목표·전략·전술 대조표(SideDoctrineComparison)가 정본이므로,
     여기서는 기존에 이미 적어 둔 값이 있을 때만 보여 주고 빈 중복 입력칸은 숨긴다 */
  const activeTextFields = TEXT_FIELDS.filter(
    (field) =>
      !hasComparisonSides ||
      !DOCTRINE_OVERLAP_KEYS.has(field.key) ||
      Boolean(String(md[field.key] ?? '').trim()),
  )
  const filledText = activeTextFields.filter((field) => String(md[field.key] ?? '').trim())
  const emptyText = activeTextFields.filter((field) => !String(md[field.key] ?? '').trim())
  const hasAnything =
    filledText.length > 0 || combatTypes.length > 0 || warCost.trim() !== '' || Boolean(md.conflictType)
  const [showEmpty, setShowEmpty] = useState(false)
  const emptyCount =
    emptyText.length +
    (combatTypes.length === 0 ? 1 : 0) +
    (warCost.trim() === '' ? 1 : 0) +
    (showConflictType && !md.conflictType ? 1 : 0)
  const isShown = (filled: boolean) => filled || showEmpty

  const textRow = (field: (typeof TEXT_FIELDS)[number]) => (
    <S.DefRow key={field.key}>
      <S.DefLabel>{field.label}</S.DefLabel>
      <S.DefValue>
        <InlineText
          value={(md[field.key] as string | undefined) ?? ''}
          onSave={(next) => updateDetails({ [field.key]: next.trim() || undefined })}
          placeholder={
            field.key === 'territoryChanges'
              ? '전선·점령 경과 요약 (국가별 분할·할양 정본은 아래 영토 이전 섹션)'
              : '입력'
          }
          multiline
          multilineEnter
        />
        {field.key === 'territoryChanges' && onJumpToTerritory && (
          <CanonicalJumpBtn type="button" onClick={onJumpToTerritory}>
            <span>국가별 득실 합계·영역 지도는 아래 ‘영토 이전’ 섹션에서 기록</span>
            <FiArrowRight size={12} aria-hidden />
          </CanonicalJumpBtn>
        )}
      </S.DefValue>
    </S.DefRow>
  )

  return (
    <S.Section id="module-military-details">
      <S.SectionHeaderGroup>
        <S.SectionHeader>
          <S.SectionTitle>작전 총괄 · 전장 개요</S.SectionTitle>
          <S.SectionSubtitle>전투 양상(지상·해상·공중) · 종합 결과 · 전쟁 비용</S.SectionSubtitle>
          <S.SectionActions>
            <ModuleRemoveAction
              label="작전 총괄 정보"
              onRemove={() =>
                onPatch(
                  buildMilitaryPatch(event, () => null),
                )
              }
            />
          </S.SectionActions>
        </S.SectionHeader>
      </S.SectionHeaderGroup>

      <FlatLedgerBody>
        <S.Definitions>
          {showConflictType && isShown(Boolean(md.conflictType)) && (
            <S.DefRow>
              <S.DefLabel>분쟁 유형</S.DefLabel>
              <S.DefValue>
                <InlineSelect
                  value={md.conflictType ?? ''}
                  options={CONFLICT_TYPES}
                  onSave={(next) =>
                    updateDetails({ conflictType: next || undefined })
                  }
                  placeholder="선택"
                />
              </S.DefValue>
            </S.DefRow>
          )}

          {isShown(combatTypes.length > 0) && (
            <S.DefRow>
              <S.DefLabel>전투 유형</S.DefLabel>
              <S.DefValue>
                <ChipRow>
                  {COMBAT_TYPES.map((ct) => (
                    <ToggleChip
                      key={ct.value}
                      type="button"
                      $active={combatTypes.includes(ct.value)}
                      aria-pressed={combatTypes.includes(ct.value)}
                      onClick={() => toggleCombatType(ct.value)}
                    >
                      {ct.label}
                    </ToggleChip>
                  ))}
                </ChipRow>
              </S.DefValue>
            </S.DefRow>
          )}

          {/* 순서는 고정(목적→…→전략적 영향) — 채운 줄과 빈 줄을 갈라 놓지 않는다 */}
          {activeTextFields.filter((field) => isShown(filledText.includes(field))).map(textRow)}

          {isShown(warCost.trim() !== '') && (
            <S.DefRow>
              <S.DefLabel>전쟁 비용</S.DefLabel>
              <S.DefValue>
                <InlineText
                  value={warCost}
                  onSave={(next) => onPatch({ warCost: next.trim() || undefined })}
                  placeholder="입력"
                />
              </S.DefValue>
            </S.DefRow>
          )}
        </S.Definitions>
        {!hasAnything && !showEmpty && <EmptyNote>아직 적은 작전 정보가 없습니다.</EmptyNote>}
        {emptyCount > 0 && (
          <EmptyToggle type="button" aria-expanded={showEmpty} onClick={() => setShowEmpty((prev) => !prev)}>
            {showEmpty ? <FiChevronUp aria-hidden /> : <FiChevronDown aria-hidden />}
            {showEmpty ? '빈 항목 접기' : hasAnything ? `비어 있는 항목 ${emptyCount}개 펼치기` : `항목 채우기 (${emptyCount})`}
          </EmptyToggle>
        )}
      </FlatLedgerBody>
    </S.Section>
  )
}

const FlatLedgerBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`

const ChipRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

const ToggleChip = styled.button<{ $active: boolean }>`
  padding: 4px 12px;
  border-radius: ${RADIUS.PILL};
  border: 1px solid
    ${({ theme, $active }) =>
      $active
        ? MODULE_COLOR['military-details']
        : theme.mode === 'dark'
        ? 'rgba(255,255,255,0.16)'
        : 'rgba(0, 0, 0, 0.16)'};
  background: ${({ $active }) =>
    $active ? `${MODULE_COLOR['military-details']}1a` : 'transparent'};
  color: ${({ theme, $active }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.14s, background 0.14s, color 0.14s;

  &:hover {
    border-color: ${MODULE_COLOR['military-details']};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

/** 빈 줄 펼치기 — 카드 안 마지막 줄, 낮은 목소리의 글자 버튼 */
const EmptyToggle = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-top: 6px;
  padding: 4px 0;
  border: none;
  background: transparent;
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }

  svg {
    width: 13px;
    height: 13px;
  }
`

const EmptyNote = styled.p`
  margin: 0;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const CanonicalJumpBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: 4px;
  padding: 2px 0;
  border: none;
  background: transparent;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  cursor: pointer;

  &:hover {
    text-decoration: underline;
    text-underline-offset: 2px;
  }
`
