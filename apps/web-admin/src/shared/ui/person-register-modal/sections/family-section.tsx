/**
 * 인물 등록/수정 폼의 "가족" 탭.
 * - 가계도(family-tree)가 곧 입력 칸 — 부모·배우자 자리에서 바로 고르고, 형제자매·자녀는 이어진 대로 보인다.
 * - 혼인 정보(혼인일·서열·메모)는 가계도 아래에 배우자마다 한 묶음.
 * - 각 슬롯 위에 "최근 등록한 인물" dashed 칩 행 (또 등록 모드에서 가계 일괄 등록 가속).
 * - 슬롯 클릭 시 PersonSelectModal — 검색·필터·"+ 새 인물" 인라인 등록.
 */
import React, { useEffect, useMemo, useState } from 'react'

import { FiAlertCircle, FiChevronDown, FiPlus } from 'react-icons/fi'
import { softFieldCss } from '@/shared/styles/soft-field'
import styled from 'styled-components'

import type { PersonResponseDto } from '@/shared/api/persons'
import {
  MARRIAGE_END_REASON_OPTIONS,
  MARRIAGE_RANK_OPTIONS,
} from '@/shared/lib/marriage-rank-labels'
import {
  buildPartialDateString,
  emptyPartialDateParts,
  hasAnyPartialDateInput,
  isPartialRangeInverted,
  parsePartialDateString,
  type PartialDateParts,
} from '@/shared/lib/partial-date-string'
import { getPersonDisplayName } from '@/shared/lib/person-display-name'
import { confirm } from '@/shared/ui/confirm-dialog'
import { notify } from '@/shared/ui/toast'
import { DatePickerModal } from '@/shared/ui/date-picker/date-picker-modal'
import { PersonSelectModal } from '@/shared/ui/person-select-modal/person-select-modal'
import {
  FormRows,
  Textarea,
} from '@/shared/ui/register-form-layout/register-form-layout.styles'

import {
  FONT,
  FieldError,
  RADIUS,
  inputFocusMixin,
  mobileInputFontMixin,
} from '../_form-primitives'
import {
  AdoptiveToggle,
  ChildStem,
  ChildrenRow,
  Couple,
  Generation,
  Junction,
  ParentSeat,
  RelativeFaces,
  SelfCell,
  SelfNode,
  SelfRow,
  SiblingCell,
  SpouseCell,
  SpouseSeat,
  Tree,
} from './family-tree'
import { InlineDateField } from './inline-date-field'
import {
  buildPersonSearchOptions,
  personBirthSignedYear,
  type BirthAnchor,
  type RelationKind,
} from '../relation-search-options'
import {
  InlineSearchSelect,
  type SearchOption,
} from './inline-search-select'

/**
 * 배우자 폼 행 — 혼인일은 명시적 파츠(era/연/월/일) 상태.
 * (단일 문자열 왕복은 "월을 지우면 일이 소실·빈 행 BC 토글 무반응" 같은 편집 중간 상태를
 *  표현 못 해 파츠 상태로 정규화. 저장 시 partialPartsToDateInfo가 정밀도 사다리를 적용.)
 */
export interface SpouseFormRow {
  spouseId: string
  start: PartialDateParts
  end: PartialDateParts
  /** MarriageRank 토큰 또는 ''(미분류) */
  rank: string
  /** MarriageEndReason 토큰 또는 ''(유지/미지정) */
  endReason?: string
  /** 서열 귀속 주체 인물 ID (반대편에서 편집 시 역전 방지용 보존 필드) */
  rankHolderId?: string | null
  note: string | null
}

/**
 * 구형 draft 스냅샷(부분 정밀 문자열 marriageStartDate / 네이티브 date 'YYYY-MM-DD') 호환 —
 * 어떤 저장 형상이 와도 SpouseFormRow로 승격한다.
 */
export function normalizeSpouseRow(
  raw:
    | (Partial<SpouseFormRow> & {
        marriageStartDate?: string
        marriageEndDate?: string
        marriageRank?: string | null
        marriageEndReason?: string | null
      })
    | null
    | undefined,
): SpouseFormRow {
  return {
    spouseId: raw?.spouseId ?? '',
    start: raw?.start ?? parsePartialDateString(raw?.marriageStartDate),
    end: raw?.end ?? parsePartialDateString(raw?.marriageEndDate),
    rank: raw?.rank ?? raw?.marriageRank ?? '',
    endReason: raw?.endReason ?? raw?.marriageEndReason ?? '',
    rankHolderId: raw?.rankHolderId ?? null,
    note: raw?.note ?? null,
  }
}

export interface FamilySectionProps {
  fid: (key: string) => string
  // 가족 슬롯
  fatherId: string
  motherId: string
  adoptiveFatherId?: string
  adoptiveMotherId?: string
  /** 사생아·서출 — 가계도 카드 별표(*) 마커 */
  illegitimate: boolean
  /** 출생 서열 (1-base 숫자 문자열, 빈 문자열 = 미지정) */
  birthOrder: string
  /** 성별 내 출생 서열 (장남/2남/장녀 등, 1-base 숫자 문자열) */
  genderBirthOrder?: string
  /** 배우자 관계 반복 행 (배우자 + 혼인 시작/종료일·서열·해소사유 + 메모) */
  spouseRows: SpouseFormRow[]
  setFatherId: (id: string) => void
  setMotherId: (id: string) => void
  setAdoptiveFatherId?: (id: string) => void
  setAdoptiveMotherId?: (id: string) => void
  setIllegitimate: (value: boolean) => void
  setBirthOrder: (value: string) => void
  setGenderBirthOrder?: (value: string) => void
  setSpouseRows: React.Dispatch<React.SetStateAction<SpouseFormRow[]>>
  // PersonSelectModal 표시 상태(= "+ 새 인물" 생성 분기)
  showFatherModal: boolean
  showMotherModal: boolean
  showAdoptiveFatherModal?: boolean
  showAdoptiveMotherModal?: boolean
  showSpouseModal: boolean
  setShowFatherModal: (v: boolean) => void
  setShowMotherModal: (v: boolean) => void
  setShowAdoptiveFatherModal?: (v: boolean) => void
  setShowAdoptiveMotherModal?: (v: boolean) => void
  setShowSpouseModal: (v: boolean) => void
  /** 인라인 검색 옵션 원천 — 인물 풀 + 수정 모드 편집 캐시 합집합(즉시 표시) */
  knownPersons: PersonResponseDto[]
  // PersonSelectModal에 넘길 데이터(검색·"+ 새 인물" 생성)
  persons: PersonResponseDto[]
  setPersons: React.Dispatch<React.SetStateAction<PersonResponseDto[]>>
  /** "최근 등록한 인물" — 또 등록 모드 + 슬롯/현재 인물 제외 */
  recentCandidates: PersonResponseDto[]
  // 폼 컨텍스트
  editPersonId?: string | null
  countryId: string
  historicalCountryId?: string
  /** 수정 모드 상세 응답에서 확보된 조부모 등 상위 직계 존속 ID 목록 */
  initialAncestorIds?: string[]
  /** 수정 모드 상세 응답에서 확보된 자녀 등 직계 비속 ID 목록 */
  initialDescendantIds?: string[]
  /** 수정 모드 상세 응답에서 확보된 형제자매 ID 목록 */
  initialSiblingIds?: string[]
  /** 수정 모드 상세 응답의 자녀 ID — 가계도 아래 세대로 보여 준다 */
  initialChildIds?: string[]
  /** 가계도 한가운데 — 지금 등록하는 인물 */
  self: { name: string; photoUrl: string | null; years: string }
  /**
   * 이 인물의 출생 부호 연도(본인 생몰년, 없으면 고른 가족에서 추정 — estimateBirthAnchor) —
   * 부모·배우자 후보를 시기가 맞는 순으로 앞에 묶는다(없으면 묶지 않음)
   */
  subjectBirthAnchor?: BirthAnchor | null
  // 부모 dirty 추적
  markDirty: () => void
  /**
   * 배우자 혼인일 달력(DatePickerModal) 열림 여부를 부모에 보고 — 열린 채로 ⌘Enter가
   * 폼을 뒤에서 제출하지 않도록 부모 anyModalOpen에 포함시키기 위함(affiliation과 동일 패턴).
   */
  onDateModalOpenChange?: (open: boolean) => void
}

export function FamilySection({
  fid,
  fatherId,
  motherId,
  adoptiveFatherId = '',
  adoptiveMotherId = '',
  illegitimate,
  birthOrder,
  genderBirthOrder = '',
  spouseRows,
  setFatherId,
  setMotherId,
  setAdoptiveFatherId,
  setAdoptiveMotherId,
  setIllegitimate,
  setBirthOrder,
  setGenderBirthOrder,
  setSpouseRows,
  showFatherModal,
  showMotherModal,
  showAdoptiveFatherModal = false,
  showAdoptiveMotherModal = false,
  showSpouseModal,
  setShowFatherModal,
  setShowMotherModal,
  setShowAdoptiveFatherModal,
  setShowAdoptiveMotherModal,
  setShowSpouseModal,
  knownPersons,
  persons,
  setPersons,
  recentCandidates,
  editPersonId,
  countryId,
  historicalCountryId,
  initialAncestorIds,
  initialDescendantIds,
  initialSiblingIds,
  initialChildIds,
  self,
  subjectBirthAnchor = null,
  markDirty,
  onDateModalOpenChange,
}: FamilySectionProps) {
  const handleCreatedPerson = (p: PersonResponseDto) =>
    setPersons((prev) => [...prev, p])

  // ─── 배우자 반복 행 ──────────────────────────────────────────────────────────
  /** "새 인물 등록" 모달이 채울 대상 행 인덱스 (null = 열려있지 않음/미지정). */
  const [pendingSpouseRowIndex, setPendingSpouseRowIndex] = useState<number | null>(null)
  /** 이미 배우자로 지정된 id들 — 옵션·모달 exclude 및 중복 방지용. */
  const usedSpouseIds = spouseRows.map((row) => row.spouseId).filter(Boolean)
  /**
   * 혼인 정보(혼인일·메모) disclosure — spouseId별로 수동 펼침 상태를 보관.
   * 배우자만 고르는 흔한 경우 첫인상 잡음(날짜피커 2개 + textarea)을 줄이려 기본 접힘.
   * 이미 입력된 메타가 있으면(수정 로드 포함) 항상 노출해 데이터를 숨기지 않는다.
   * index가 아니라 spouseId로 키잉해 행 삭제·정렬로 인덱스가 밀려도 펼침이 엉키지 않는다.
   */
  const [openMetaSpouseIds, setOpenMetaSpouseIds] = useState<Set<string>>(new Set())
  /** 달력 보조 모달 대상 — {행, 시작/종료}. null = 닫힘 */
  const [spouseDateModal, setSpouseDateModal] = useState<{
    index: number
    side: 'start' | 'end'
  } | null>(null)
  // 혼인일 달력 열림/닫힘을 부모에 보고 — 열린 채로 ⌘Enter 조기 제출 차단(anyModalOpen 게이트).
  useEffect(() => {
    onDateModalOpenChange?.(spouseDateModal !== null)
  }, [spouseDateModal, onDateModalOpenChange])
  const rowHasMeta = (row: SpouseFormRow) =>
    Boolean(
      hasAnyPartialDateInput(row.start) ||
        hasAnyPartialDateInput(row.end) ||
        row.rank ||
        row.endReason ||
        (row.note && row.note.trim()),
    )
  const toggleMetaOpen = (spouseId: string) =>
    setOpenMetaSpouseIds((prev) => {
      const next = new Set(prev)
      if (next.has(spouseId)) next.delete(spouseId)
      else next.add(spouseId)
      return next
    })

  const emptySpouseRow = (): SpouseFormRow => ({
    spouseId: '',
    start: emptyPartialDateParts(),
    end: emptyPartialDateParts(),
    rank: '',
    endReason: '',
    rankHolderId: null,
    note: null,
  })
  const updateSpouseRow = (index: number, patch: Partial<SpouseFormRow>) =>
    setSpouseRows((prev) =>
      prev.map((row, rowIndex) =>
        rowIndex === index ? { ...normalizeSpouseRow(row), ...patch } : row,
      ),
    )
  const removeSpouseRow = (index: number) =>
    setSpouseRows((prev) => prev.filter((_, rowIndex) => rowIndex !== index))
  /** PersonSelectModal 선택/생성 결과를 pending 행에 채운다(인덱스 없으면 중복 아닐 때 추가). */
  const fillSpouseFromModal = (id: string) => {
    setSpouseRows((prev) => {
      if (pendingSpouseRowIndex != null && pendingSpouseRowIndex < prev.length)
        return prev.map((row, rowIndex) => {
          if (rowIndex !== pendingSpouseRowIndex) return row
          const normalized = normalizeSpouseRow(row)
          return {
            ...normalized,
            spouseId: id,
            rankHolderId:
              normalized.spouseId === id ? normalized.rankHolderId : null,
          }
        })
      if (prev.some((row) => row.spouseId === id)) return prev
      return [...prev, { ...emptySpouseRow(), spouseId: id }]
    })
  }
  /** 혼인일 한 파트 갱신 — 파츠 상태 직접 패치(문자열 왕복 없음: 편집 중간 상태 보존). */
  const patchSpouseDateParts = (
    index: number,
    side: 'start' | 'end',
    patch: Partial<PartialDateParts>,
  ) => {
    setSpouseRows((prev) =>
      prev.map((raw, rowIndex) => {
        if (rowIndex !== index) return raw
        const row = normalizeSpouseRow(raw)
        return { ...row, [side]: { ...row[side], ...patch } }
      }),
    )
    markDirty()
  }

  // ─── 성별 · 직계 존비속 · 2촌 형제자매 후보 제외 집합 ────────────────────────
  const {
    femaleIds,
    maleIds,
    higherAncestorIds,
    allDescendantIds,
    allLinealIds,
    siblingIds,
    spouseConflictParentIds,
    peopleById,
    siblingPeople,
    childPeople,
  } = useMemo(() => {
    const fSet = new Set<string>()
    const mSet = new Set<string>()
    const byId = new Map<string, PersonResponseDto>()
    for (const p of [...knownPersons, ...persons]) {
      if (!p?.id) continue
      byId.set(p.id, p)
      const g = (p.gender ?? '').toUpperCase()
      if (g === 'FEMALE') fSet.add(p.id)
      else if (g === 'MALE') mSet.add(p.id)
    }

    const directParents = [
      fatherId,
      motherId,
      adoptiveFatherId,
      adoptiveMotherId,
    ].filter(Boolean)
    const directParentSet = new Set(directParents)

    // 1) 상향 BFS: 조부모·증조부모 등 2세대 이상 상위 직계 존속
    const higherAncSet = new Set<string>(
      (initialAncestorIds ?? []).filter(
        (id) => Boolean(id) && id !== editPersonId && !directParentSet.has(id),
      ),
    )
    const upQueue = [...directParents, ...higherAncSet]
    const seenUp = new Set<string>(editPersonId ? [editPersonId] : [])
    while (upQueue.length > 0) {
      const cur = upQueue.shift()!
      if (!cur || seenUp.has(cur)) continue
      seenUp.add(cur)
      if (!directParentSet.has(cur)) higherAncSet.add(cur)
      const node = byId.get(cur) as
        | (PersonResponseDto & {
            adoptiveFatherId?: string | null
            adoptiveMotherId?: string | null
          })
        | undefined
      if (!node) continue
      for (const nextP of [
        node.fatherId,
        node.motherId,
        node.adoptiveFatherId,
        node.adoptiveMotherId,
      ]) {
        if (nextP && !seenUp.has(nextP)) upQueue.push(nextP)
      }
    }

    // 2) 하향 BFS 인덱스: 부모 → 자녀 맵 (직계 비속 및 배우자 직계 비속 추적 공유)
    const childrenByParent = new Map<string, string[]>()
    for (const p of byId.values()) {
      const pExt = p as PersonResponseDto & {
        adoptiveFatherId?: string | null
        adoptiveMotherId?: string | null
      }
      for (const pid of [
        pExt.fatherId,
        pExt.motherId,
        pExt.adoptiveFatherId,
        pExt.adoptiveMotherId,
      ]) {
        if (!pid || pid === pExt.id) continue
        const list = childrenByParent.get(pid) ?? []
        if (!list.includes(pExt.id)) list.push(pExt.id)
        childrenByParent.set(pid, list)
      }
    }

    const descSet = new Set<string>(
      (initialDescendantIds ?? []).filter(
        (id) => Boolean(id) && id !== editPersonId,
      ),
    )
    if (editPersonId) {
      const downQueue = [editPersonId, ...descSet]
      const seenDown = new Set<string>()
      while (downQueue.length > 0) {
        const cur = downQueue.shift()!
        if (!cur || seenDown.has(cur)) continue
        seenDown.add(cur)
        if (cur !== editPersonId) descSet.add(cur)
        for (const cid of childrenByParent.get(cur) ?? []) {
          if (!seenDown.has(cid)) downQueue.push(cid)
        }
      }
    }

    // 3) 2촌 형제자매: 현재 지정된 부모·양부모 중 하나라도 공유하는 인물
    const sibSet = new Set<string>(
      directParentSet.size > 0
        ? (initialSiblingIds ?? []).filter(
            (id) => Boolean(id) && id !== editPersonId,
          )
        : [],
    )
    if (directParentSet.size > 0) {
      for (const p of byId.values()) {
        if (!p.id || p.id === editPersonId) continue
        const pExt = p as PersonResponseDto & {
          adoptiveFatherId?: string | null
          adoptiveMotherId?: string | null
        }
        const pParents = [
          pExt.fatherId,
          pExt.motherId,
          pExt.adoptiveFatherId,
          pExt.adoptiveMotherId,
        ].filter((v): v is string => Boolean(v))
        if (pParents.some((pid) => directParentSet.has(pid))) {
          sibSet.add(p.id)
        }
      }
    }

    // 4) 배우자 역방향 부모 후보 제외:
    //    이미 선택된 배우자(usedSpouseIds)의 부모(지정 시 배우자와 2촌 형제가 됨) 및
    //    배우자의 직계 비속(지정 시 배우자가 본인의 직계 존속이 됨)은 부모 슬롯에서 제외한다.
    const spouseConflictParentSet = new Set<string>()
    for (const sid of usedSpouseIds) {
      const spNode = byId.get(sid) as
        | (PersonResponseDto & {
            adoptiveFatherId?: string | null
            adoptiveMotherId?: string | null
          })
        | undefined
      if (spNode) {
        for (const spPid of [
          spNode.fatherId,
          spNode.motherId,
          spNode.adoptiveFatherId,
          spNode.adoptiveMotherId,
        ]) {
          if (spPid) spouseConflictParentSet.add(spPid)
        }
      }
      const spDownQueue = [...(childrenByParent.get(sid) ?? [])]
      const seenSpDown = new Set<string>([sid])
      while (spDownQueue.length > 0) {
        const cur = spDownQueue.shift()!
        if (!cur || seenSpDown.has(cur)) continue
        seenSpDown.add(cur)
        spouseConflictParentSet.add(cur)
        for (const cid of childrenByParent.get(cur) ?? []) {
          if (!seenSpDown.has(cid)) spDownQueue.push(cid)
        }
      }
    }

    const childSet = new Set<string>(initialChildIds ?? [])
    for (const id of editPersonId ? (childrenByParent.get(editPersonId) ?? []) : []) childSet.add(id)
    const peopleOf = (ids: Iterable<string>) =>
      [...ids]
        .map((id) => byId.get(id))
        .filter((person): person is PersonResponseDto => Boolean(person))
        .sort(
          (left, right) =>
            (personBirthSignedYear(left) ?? Infinity) - (personBirthSignedYear(right) ?? Infinity) || 0,
        )

    const higherAncArr = [...higherAncSet]
    const descArr = [...descSet]
    return {
      femaleIds: [...fSet],
      maleIds: [...mSet],
      higherAncestorIds: higherAncArr,
      allDescendantIds: descArr,
      allLinealIds: [...directParents, ...higherAncArr, ...descArr],
      siblingIds: [...sibSet],
      spouseConflictParentIds: [...spouseConflictParentSet],
      peopleById: byId,
      siblingPeople: peopleOf(sibSet),
      childPeople: peopleOf(childSet),
    }
  }, [
    knownPersons,
    persons,
    fatherId,
    motherId,
    adoptiveFatherId,
    adoptiveMotherId,
    usedSpouseIds,
    editPersonId,
    initialAncestorIds,
    initialDescendantIds,
    initialSiblingIds,
    initialChildIds,
  ])

  /** 인물 풀 → 콤보 옵션(슬롯별 exclude 적용, 현재 선택값은 표시 유지를 위해 예외 허용). */
  /**
   * 인물 후보 — 국기·생몰년·국적을 붙이고, 출생연도를 알면 시기가 맞는 사람을 앞 묶음으로.
   * (이름만 있던 시절엔 '니콜라이 로마노프' 둘을 가를 수 없었다)
   */
  const personOptions = (
    excludeIds: string[],
    currentSelectedId?: string,
    kind: RelationKind = 'parent',
    /** 이 칸이 무엇인지('아버지') — 기준 연도를 바로 이 칸의 사람에게서 추정했으면 묶지 않는다(제자리 순환) */
    slotBasis?: string,
  ): SearchOption[] => {
    const anchor = subjectBirthAnchor && subjectBirthAnchor.basis !== slotBasis ? subjectBirthAnchor : null
    return buildPersonSearchOptions(knownPersons, {
      excludeIds,
      currentSelectedId,
      anchorBirthYear: anchor?.year ?? null,
      anchorBasis: anchor?.basis ?? null,
      kind,
    })
  }

  /** "최근 등록" 칩의 슬롯 지정 버튼 — 성별·근친 불변식에 위배되는 슬롯은 숨긴다. */
  const recentSlots: ReadonlyArray<{
    glyph: string
    label: string
    setId: (id: string) => void
    canAssign?: (person: PersonResponseDto) => boolean
  }> = [
    {
      glyph: '父',
      label: '아버지로 지정',
      setId: setFatherId,
      canAssign: (p) =>
        (p.gender ?? '').toUpperCase() !== 'FEMALE' &&
        !higherAncestorIds.includes(p.id) &&
        !allDescendantIds.includes(p.id) &&
        !spouseConflictParentIds.includes(p.id),
    },
    {
      glyph: '母',
      label: '어머니로 지정',
      setId: setMotherId,
      canAssign: (p) =>
        (p.gender ?? '').toUpperCase() !== 'MALE' &&
        !higherAncestorIds.includes(p.id) &&
        !allDescendantIds.includes(p.id) &&
        !spouseConflictParentIds.includes(p.id),
    },
    {
      glyph: '配',
      label: '배우자로 추가',
      setId: (id) =>
        setSpouseRows((prev) =>
          prev.some((row) => row.spouseId === id)
            ? prev
            : [...prev, { ...emptySpouseRow(), spouseId: id }],
        ),
      canAssign: (p) =>
        !allLinealIds.includes(p.id) && !siblingIds.includes(p.id),
    },
  ]

  /**
   * 부/모/배우자 PersonSelectModal — show/exclude/문구만 다른 동일 구조.
   * 3중 복붙 대신 config로 구동해 exclude 리스트가 서로 어긋나는 실수를 막는다.
   */
  const selectSlots: ReadonlyArray<{
    slot: 'father' | 'mother' | 'adoptiveFather' | 'adoptiveMother'
    show: boolean
    setShow: (v: boolean) => void
    selectedId: string
    setId: (id: string) => void
    excludeIds: string[]
    excludeReason: string
    title: string
    searchPlaceholder: string
  }> = [
    {
      slot: 'father',
      show: showFatherModal,
      setShow: setShowFatherModal,
      selectedId: fatherId,
      setId: setFatherId,
      excludeIds: [
        editPersonId ?? '',
        motherId,
        adoptiveFatherId,
        adoptiveMotherId,
        ...usedSpouseIds,
        ...higherAncestorIds,
        ...allDescendantIds,
        ...spouseConflictParentIds,
        ...femaleIds,
      ],
      excludeReason:
        '자기 자신, 여성 인물, 어머니·양부모·배우자(및 배우자의 부모·비속)·직계 존비속은 아버지로 선택할 수 없습니다.',
      title: '아버지 선택',
      searchPlaceholder: '아버지로 등록할 인물을 검색…',
    },
    {
      slot: 'mother',
      show: showMotherModal,
      setShow: setShowMotherModal,
      selectedId: motherId,
      setId: setMotherId,
      excludeIds: [
        editPersonId ?? '',
        fatherId,
        adoptiveFatherId,
        adoptiveMotherId,
        ...usedSpouseIds,
        ...higherAncestorIds,
        ...allDescendantIds,
        ...spouseConflictParentIds,
        ...maleIds,
      ],
      excludeReason:
        '자기 자신, 남성 인물, 아버지·양부모·배우자(및 배우자의 부모·비속)·직계 존비속은 어머니로 선택할 수 없습니다.',
      title: '어머니 선택',
      searchPlaceholder: '어머니로 등록할 인물을 검색…',
    },
    ...(setAdoptiveFatherId && setShowAdoptiveFatherModal
      ? [
          {
            slot: 'adoptiveFather' as const,
            show: showAdoptiveFatherModal,
            setShow: setShowAdoptiveFatherModal,
            selectedId: adoptiveFatherId,
            setId: setAdoptiveFatherId,
            excludeIds: [
              editPersonId ?? '',
              fatherId,
              motherId,
              adoptiveMotherId,
              ...usedSpouseIds,
              ...higherAncestorIds,
              ...allDescendantIds,
              ...spouseConflictParentIds,
              ...femaleIds,
            ],
            excludeReason:
              '자기 자신, 여성 인물, 친부모·양모·배우자(및 배우자의 부모·비속)·직계 존비속은 양부로 선택할 수 없습니다.',
            title: '양부(입양 아버지) 선택',
            searchPlaceholder: '양부로 등록할 인물을 검색…',
          },
        ]
      : []),
    ...(setAdoptiveMotherId && setShowAdoptiveMotherModal
      ? [
          {
            slot: 'adoptiveMother' as const,
            show: showAdoptiveMotherModal,
            setShow: setShowAdoptiveMotherModal,
            selectedId: adoptiveMotherId,
            setId: setAdoptiveMotherId,
            excludeIds: [
              editPersonId ?? '',
              fatherId,
              motherId,
              adoptiveFatherId,
              ...usedSpouseIds,
              ...higherAncestorIds,
              ...allDescendantIds,
              ...spouseConflictParentIds,
              ...maleIds,
            ],
            excludeReason:
              '자기 자신, 남성 인물, 친부모·양부·배우자(및 배우자의 부모·비속)·직계 존비속은 양모로 선택할 수 없습니다.',
            title: '양모(입양 어머니) 선택',
            searchPlaceholder: '양모로 등록할 인물을 검색…',
          },
        ]
      : []),
  ]

  /**
   * "최근 등록" 후보 — 단일 행으로 카드 상단 1회만. 슬롯 라벨이 chip 우측에 작은 secondary 액션
   * 으로 따라붙어 "어떤 슬롯에 넣을지" 한 번에 선택 가능. 이전: 슬롯별 3회 반복(시각 잡음).
   */
  const renderRecentChips = () => {
    if (recentCandidates.length === 0) return null
    return (
      <RecentChipRow>
        <RecentChipLabel>최근 등록</RecentChipLabel>
        {recentCandidates.map((p) => {
          const allowedSlots = recentSlots.filter(
            (slot) => !slot.canAssign || slot.canAssign(p),
          )
          if (allowedSlots.length === 0) return null
          return (
            <RecentChipGroup key={p.id} title={getPersonDisplayName(p)}>
              <RecentChipName>{getPersonDisplayName(p)}</RecentChipName>
              <RecentChipActions>
                {allowedSlots.map((slot) => (
                  <RecentSlotBtn
                    key={slot.glyph}
                    type="button"
                    aria-label={`${getPersonDisplayName(p)} ${slot.label}`}
                    title={slot.label}
                    onClick={() => {
                      slot.setId(p.id)
                      markDirty()
                      // 부/모는 단일 슬롯이라 기존 값을 덮어쓴다 — 무성 교체 대신 지정 결과를 알림.
                      notify.success(`${getPersonDisplayName(p)} · ${slot.label}`)
                    }}
                  >
                    {slot.glyph}
                  </RecentSlotBtn>
                ))}
              </RecentChipActions>
            </RecentChipGroup>
          )
        })}
      </RecentChipRow>
    )
  }

  const personOf = (id: string) => (id ? (peopleById.get(id) ?? null) : null)
  const canAdopt = Boolean(setAdoptiveFatherId && setAdoptiveMotherId)
  /** 양부모 자리 — 쓰는 인물이 드물어 접어 두고, 값이 있으면 펼친다 */
  const [adoptiveOpened, setAdoptiveOpened] = useState(false)
  const showAdoptive = canAdopt && (adoptiveOpened || Boolean(adoptiveFatherId || adoptiveMotherId))
  const parentSeat = (
    slotKey: (typeof selectSlots)[number]['slot'],
    label: string,
    side: 'left' | 'right',
  ) => {
    const slot = selectSlots.find((candidate) => candidate.slot === slotKey)
    if (!slot) return null
    return (
      <ParentSeat label={label} person={personOf(slot.selectedId)} side={side}>
        <InlineSearchSelect
          ariaLabel={label}
          placeholder={`${label} 찾기`}
          options={personOptions(slot.excludeIds, slot.selectedId, 'parent', label)}
          value={slot.selectedId}
          onChange={(id) => {
            slot.setId(id)
            markDirty()
          }}
          onCreateNew={() => slot.setShow(true)}
          createLabel="새 인물 등록"
          limit={30}
        />
      </ParentSeat>
    )
  }

  const normalizedSpouses = spouseRows.map(normalizeSpouseRow)
  const spouseSeats = normalizedSpouses.some((row) => !row.spouseId)
    ? normalizedSpouses
    : [...normalizedSpouses, emptySpouseRow()]
  const chooseSpouse = async (index: number, id: string) => {
    const row = normalizedSpouses[index]
    if (!row) {
      if (id) setSpouseRows((prev) => [...prev, { ...emptySpouseRow(), spouseId: id }])
    } else if (id) {
      updateSpouseRow(index, {
        spouseId: id,
        ...(row.spouseId !== id ? { rankHolderId: null } : {}),
      })
    } else {
      // 자리를 비우면 그 혼인 정보도 함께 사라진다 — 적어 둔 것이 있으면 먼저 묻는다
      if (rowHasMeta(row)) {
        const ok = await confirm({
          title: '배우자 삭제',
          message: `${index + 1}번째 배우자를 지울까요? 입력한 혼인일·메모도 함께 삭제됩니다.`,
          confirmLabel: '삭제',
          danger: true,
        })
        if (!ok) return
      }
      removeSpouseRow(index)
    }
    markDirty()
  }

  return (
    <FormRows>
      {renderRecentChips()}
      <Tree role="group" aria-label="가계도">
        {canAdopt && !showAdoptive && (
          <AdoptiveToggle type="button" onClick={() => setAdoptiveOpened(true)}>
            <FiPlus size={13} aria-hidden /> 양부모
          </AdoptiveToggle>
        )}
        <Generation $split={showAdoptive}>
          <Couple $filled={Boolean(fatherId || motherId)}>
            {parentSeat('father', '아버지', 'left')}
            {parentSeat('mother', '어머니', 'right')}
          </Couple>
          {showAdoptive && (
            <Couple $filled={Boolean(adoptiveFatherId || adoptiveMotherId)}>
              {parentSeat('adoptiveFather', '양부', 'left')}
              {parentSeat('adoptiveMother', '양모', 'right')}
            </Couple>
          )}
        </Generation>
        {showAdoptive && <Junction $filled={Boolean(adoptiveFatherId || adoptiveMotherId)} />}
        <SelfRow>
          {siblingPeople.length > 0 ? (
            <SiblingCell>
              <RelativeFaces title="형제자매" people={siblingPeople} />
            </SiblingCell>
          ) : (
            <span />
          )}
          <SelfCell
            $hasParent={Boolean(fatherId || motherId || adoptiveFatherId || adoptiveMotherId)}
            $hasSpouse={usedSpouseIds.length > 0}
          >
            <SelfNode {...self} />
            <IllegitimateRow>
        <IllegitimateCheckbox
          type="checkbox"
          id={fid('illegitimate')}
          checked={illegitimate}
          onChange={(e) => {
            setIllegitimate(e.target.checked)
            markDirty()
          }}
        />
        <IllegitimateLabel
          htmlFor={fid('illegitimate')}
          title="가계도에서 이름 옆 별표(*)로 표시됩니다"
        >
          사생아·서출
        </IllegitimateLabel>
        {setGenderBirthOrder && (
          <BirthOrderGroup title="성별 내 출생 순서(장남=1, 2남=2, 장녀=1 등). 가계도 카드의 '장남·3남·장녀' 배지에 우선 표시됩니다">
            <BirthOrderLabel htmlFor={fid('gender-birth-order')}>
              성별 서열
            </BirthOrderLabel>
            <BirthOrderInput
              id={fid('gender-birth-order')}
              type="number"
              min={1}
              step={1}
              inputMode="numeric"
              placeholder="예: 1"
              value={genderBirthOrder}
              onChange={(e) => {
                const raw = e.target.value.replace(/[^0-9]/g, '')
                setGenderBirthOrder(raw)
                markDirty()
              }}
            />
            <BirthOrderUnit>남/녀</BirthOrderUnit>
          </BirthOrderGroup>
        )}
        <BirthOrderGroup title="형제·자매 중 전체 출생 순서(1 이상 정수). 동년생·출생연도 미상 형제의 가계도 정렬에 사용됩니다">
          <BirthOrderLabel htmlFor={fid('birth-order')}>
            전체 출생순
          </BirthOrderLabel>
          <BirthOrderInput
            id={fid('birth-order')}
            type="number"
            min={1}
            step={1}
            inputMode="numeric"
            placeholder="예: 1"
            value={birthOrder}
            onChange={(e) => {
              const raw = e.target.value.replace(/[^0-9]/g, '')
              setBirthOrder(raw)
              markDirty()
            }}
          />
          <BirthOrderUnit>번째</BirthOrderUnit>
        </BirthOrderGroup>
            </IllegitimateRow>
            {childPeople.length > 0 && <ChildStem aria-hidden />}
          </SelfCell>
          <SpouseCell>
            {/* 마지막 빈 자리는 늘 열려 있다 — 고르면 행이 생기고 다음 자리가 이어진다 */}
            {spouseSeats.map((row, index) => (
              <SpouseSeat
                key={index}
                label={index === 0 ? '배우자' : row.spouseId ? `배우자 ${index + 1}` : '배우자 한 명 더'}
                person={personOf(row.spouseId)}
                action={
                  row.spouseId && !rowHasMeta(row) ? (
                    <SpouseMetaToggle
                      type="button"
                      aria-expanded={openMetaSpouseIds.has(row.spouseId)}
                      onClick={() => toggleMetaOpen(row.spouseId)}
                    >
                      {openMetaSpouseIds.has(row.spouseId) ? '혼인 정보 접기' : '혼인일·서열·메모 적기'}
                    </SpouseMetaToggle>
                  ) : null
                }
              >
                <InlineSearchSelect
                  ariaLabel={`배우자 ${index + 1}`}
                  placeholder="배우자 찾기"
                  options={personOptions(
                    [
                      editPersonId ?? '',
                      ...allLinealIds,
                      ...siblingIds,
                      // 다른 자리에 이미 지정된 배우자는 제외(같은 자리 값은 표시 유지)
                      ...usedSpouseIds.filter((id) => id !== row.spouseId),
                    ],
                    row.spouseId,
                    'spouse',
                    '배우자',
                  )}
                  value={row.spouseId}
                  onChange={(id) => void chooseSpouse(index, id)}
                  onCreateNew={() => {
                    setPendingSpouseRowIndex(index)
                    setShowSpouseModal(true)
                  }}
                  createLabel="새 인물 등록"
                  limit={30}
                />
              </SpouseSeat>
            ))}
          </SpouseCell>
        </SelfRow>
        {childPeople.length > 0 && (
          <ChildrenRow>
            <RelativeFaces title="자녀" people={childPeople} />
          </ChildrenRow>
        )}
      </Tree>
      {/* 혼인 정보 — 배우자마다 한 묶음. 값이 있으면 늘 보이고, 없으면 자리의 단추로 연다 */}
      {spouseSeats.map((row, index) => {
        if (!row.spouseId || !(rowHasMeta(row) || openMetaSpouseIds.has(row.spouseId))) return null
        // 역전 검증 — 공통 정밀도까지만 보수 비교(연만 아는 종료일 오탐 방지, BC 안전)
        const dateInverted = isPartialRangeInverted(row.start, row.end)
        const dateErrorId = fid(`spouse-${index}-date-error`)
        const spouse = personOf(row.spouseId)
        return (
          <Marriage key={row.spouseId} aria-label={`배우자 ${index + 1} 혼인 정보`}>
            <h4>
              혼인 <span>{spouse ? getPersonDisplayName(spouse) : `배우자 ${index + 1}`}</span>
            </h4>
            <SpouseRowMeta>
              {/* 혼인일 — 생몰일과 동일한 era/연/월/일 입력(연도만·BC 지원). 월·일은 비워도 된다. */}
              <SpouseMetaField>
                <SpouseDateLabel>혼인 시작</SpouseDateLabel>
                <InlineDateField
                  ariaLabel={`배우자 ${index + 1} 혼인 시작일`}
                  era={row.start.era}
                  year={row.start.year}
                  month={row.start.month}
                  day={row.start.day}
                  onEra={(era) => patchSpouseDateParts(index, 'start', { era })}
                  onYear={(value) => patchSpouseDateParts(index, 'start', { year: value })}
                  onMonth={(value) => patchSpouseDateParts(index, 'start', { month: value })}
                  onDay={(value) => patchSpouseDateParts(index, 'start', { day: value })}
                  onOpenPicker={() => setSpouseDateModal({ index, side: 'start' })}
                />
              </SpouseMetaField>
              <SpouseMetaField>
                <SpouseDateLabel>혼인 종료</SpouseDateLabel>
                <InlineDateField
                  ariaLabel={`배우자 ${index + 1} 혼인 종료일`}
                  era={row.end.era}
                  year={row.end.year}
                  month={row.end.month}
                  day={row.end.day}
                  onEra={(era) => patchSpouseDateParts(index, 'end', { era })}
                  onYear={(value) => patchSpouseDateParts(index, 'end', { year: value })}
                  onMonth={(value) => patchSpouseDateParts(index, 'end', { month: value })}
                  onDay={(value) => patchSpouseDateParts(index, 'end', { day: value })}
                  onOpenPicker={() => setSpouseDateModal({ index, side: 'end' })}
                  error={dateInverted}
                  ariaDescribedBy={dateInverted ? dateErrorId : undefined}
                />
              </SpouseMetaField>
              {/* 혼인 해소 사유 — 사별·이혼·폐비 등 (유지/미지정 허용) */}
              <SpouseMetaField>
                <SpouseDateLabel>해소 사유</SpouseDateLabel>
                <SpouseRankSelectWrap>
                  <SpouseRankSelect
                    aria-label={`배우자 ${index + 1} 혼인 해소 사유`}
                    value={row.endReason ?? ''}
                    onChange={(event) => {
                      updateSpouseRow(index, { endReason: event.target.value })
                      markDirty()
                    }}
                  >
                    <option value="">유지/미지정</option>
                    {MARRIAGE_END_REASON_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </SpouseRankSelect>
                  <SpouseRankCaret>
                    <FiChevronDown size={14} />
                  </SpouseRankCaret>
                </SpouseRankSelectWrap>
              </SpouseMetaField>
              {/* 혼인 서열/형태 — 정실·계비·후궁 등 (미분류 허용) */}
              <SpouseMetaField>
                <SpouseDateLabel>서열</SpouseDateLabel>
                <SpouseRankSelectWrap>
                  <SpouseRankSelect
                    aria-label={`배우자 ${index + 1} 혼인 서열`}
                    value={row.rank}
                    onChange={(event) => {
                      updateSpouseRow(index, { rank: event.target.value })
                      markDirty()
                    }}
                  >
                    <option value="">미분류</option>
                    {MARRIAGE_RANK_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </SpouseRankSelect>
                  <SpouseRankCaret>
                    <FiChevronDown size={14} />
                  </SpouseRankCaret>
                </SpouseRankSelectWrap>
              </SpouseMetaField>
            </SpouseRowMeta>
            {dateInverted && (
              <FieldError id={dateErrorId} role="alert">
                <FiAlertCircle size={13} />
                혼인 종료일이 시작일보다 빠릅니다.
              </FieldError>
            )}
            <SpouseNoteTextarea
              aria-label={`배우자 ${index + 1} 설명`}
              value={row.note ?? ''}
              onChange={(e) => {
                updateSpouseRow(index, { note: e.target.value || null })
                markDirty()
              }}
              placeholder="1대 왕비, 재위 기간 중 사망"
              rows={2}
            />
          </Marriage>
        )
      })}
      {/* 부·모 PersonSelectModal — config 구동(검색·exclude·생성 보존). */}
      {selectSlots.map((slot) =>
        slot.show ? (
          <PersonSelectModal
            key={slot.slot}
            persons={persons}
            selectedPersonId={slot.selectedId}
            onSelect={(id) => {
              slot.setId(id)
              slot.setShow(false)
              markDirty()
            }}
            onClose={() => slot.setShow(false)}
            excludeIds={slot.excludeIds.filter(Boolean)}
            excludeReason={slot.excludeReason}
            title={slot.title}
            searchPlaceholder={slot.searchPlaceholder}
            allowCreate
            defaultCountryId={countryId || undefined}
            defaultHistoricalCountryId={historicalCountryId || undefined}
            onCreatedPerson={handleCreatedPerson}
          />
        ) : null,
      )}
      {/* 배우자 혼인일 달력 보조 — AD/BC 토글 지원, 선택 결과('-YYYY-MM-DD')를 파츠로 반영. */}
      {spouseDateModal &&
        (() => {
          const targetRow = normalizeSpouseRow(spouseRows[spouseDateModal.index])
          const targetParts =
            spouseDateModal.side === 'start' ? targetRow.start : targetRow.end
          // 부분 정밀(연만·연월) 값은 달력 초기값으로 못 쓴다 — 완전일자일 때만 전달
          const initialDate =
            targetParts.year && targetParts.month && targetParts.day
              ? buildPartialDateString(targetParts)
              : undefined
          return (
            <DatePickerModal
              isOpen
              onSelect={(date) => {
                patchSpouseDateParts(
                  spouseDateModal.index,
                  spouseDateModal.side,
                  parsePartialDateString(date),
                )
                setSpouseDateModal(null)
              }}
              onClose={() => setSpouseDateModal(null)}
              initialDate={initialDate}
            />
          )
        })()}
      {/* 배우자 "새 인물 등록" 모달 — pending 행을 채운다(검색·생성). */}
      {showSpouseModal && (
        <PersonSelectModal
          persons={persons}
          selectedPersonId={
            pendingSpouseRowIndex != null
              ? spouseRows[pendingSpouseRowIndex]?.spouseId ?? ''
              : ''
          }
          onSelect={(id) => {
            fillSpouseFromModal(id)
            setShowSpouseModal(false)
            setPendingSpouseRowIndex(null)
            markDirty()
          }}
          onClose={() => {
            setShowSpouseModal(false)
            setPendingSpouseRowIndex(null)
          }}
          excludeIds={[
            editPersonId ?? '',
            ...allLinealIds,
            ...siblingIds,
            // 다른 행에 이미 지정된 배우자 제외(현재 편집 중 행 값은 허용)
            ...usedSpouseIds.filter(
              (id) =>
                pendingSpouseRowIndex == null ||
                id !== spouseRows[pendingSpouseRowIndex]?.spouseId,
            ),
          ].filter(Boolean)}
          excludeReason="자기 자신, 직계 존비속(부모·양부모·조부모·자녀 등)·형제자매·이미 지정된 배우자는 배우자로 선택할 수 없습니다."
          title="배우자 선택"
          searchPlaceholder="배우자로 등록할 인물을 검색…"
          allowCreate
          defaultCountryId={countryId || undefined}
          defaultHistoricalCountryId={historicalCountryId || undefined}
          onCreatedPerson={handleCreatedPerson}
        />
      )}
    </FormRows>
  )
}

// ─── Styled (가족 섹션 전용) ──────────────────────────────────────────────────

/** 사생아·서출 체크박스 행 — 부모 슬롯 아래. */
const IllegitimateRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px 14px;
  padding-top: 8px;
`

const BirthOrderGroup = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
`

const BirthOrderLabel = styled.label`
  font-size: 12px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const BirthOrderInput = styled.input`
  width: 58px;
  height: 28px;
  padding: 0 8px;
  font-size: ${FONT.meta};
  border-radius: ${RADIUS.control};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.03)' : '#f9fafb'};
  color: ${({ theme }) => theme.colors.text.primary};
  ${mobileInputFontMixin}
  ${({ theme }) => inputFocusMixin(theme)}
  ${softFieldCss()}
`

const BirthOrderUnit = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const IllegitimateCheckbox = styled.input`
  width: 16px;
  height: 16px;
  margin: 0 -6px 0 0;
  cursor: pointer;
  accent-color: ${({ theme }) => theme.colors.primary};
`

const IllegitimateLabel = styled.label`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;
`

/**
 * 최근 등록 chip — 슬롯별 반복(이전: 3회) → 단일 행에 통합.
 * 한 인물 chip 옆에 父/母/配 미니 액션이 따라붙어 한 번에 슬롯 지정.
 */
const RecentChipRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  margin-bottom: 8px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(128, 128, 128, 0.06)'
      : 'rgba(128, 128, 128, 0.04)'};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.18)'
        : 'rgba(128, 128, 128, 0.18)'};
  border-radius: ${RADIUS.card};
`

const RecentChipLabel = styled.span`
  font-size: ${FONT.eyebrow};
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  text-transform: uppercase;
  letter-spacing: 0.04em;
`

const RecentChipGroup = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 4px 3px 10px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : '#fff'};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  border-radius: ${RADIUS.pill};
  max-width: 280px;
`

const RecentChipName = styled.span`
  font-size: ${FONT.meta};
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.primary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 160px;
`

const RecentChipActions = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
`

/** 父/母/配 mini 슬롯 버튼 — 한 인물을 빠르게 슬롯에 꽂는 inline action.
 *  글리프는 22px로 유지하되 ::before 투명 히트박스로 실제 탭 영역을 26px(≥WCAG 2.5.8)로 확대. */
const RecentSlotBtn = styled.button`
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  background: transparent;
  border: none;
  border-radius: 50%;
  cursor: pointer;
  transition:
    color 0.15s,
    background 0.15s;

  &::before {
    content: '';
    position: absolute;
    inset: -2px;
  }

  &:hover {
    color: ${({ theme }) => theme.colors.button.text};
    background: ${({ theme }) => theme.colors.primary};
  }
`

const SpouseNoteTextarea = styled(Textarea)`
  max-width: none;
`

const Marriage = styled.section`
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 26px;
  padding-top: 18px;
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};

  h4 {
    margin: 0;
    font-size: 13.5px;
    font-weight: 700;
    color: ${({ theme }) => theme.colors.text.primary};
  }
  h4 span {
    margin-left: 4px;
    font-weight: 500;
    color: ${({ theme }) => theme.colors.text.secondary};
  }
`

/** 혼인 정보(혼인일·메모) disclosure 토글 — 경량 ghost 텍스트(카드-인-카드 금지, canon). */
const SpouseMetaToggle = styled.button`
  padding: 0;
  font: inherit;
  font-size: 11.5px;
  line-height: 16px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  background: transparent;
  border: none;
  cursor: pointer;
  transition: color 0.15s;

  &:hover {
    color: ${({ theme }) => theme.colors.primary};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 2px;
    border-radius: 4px;
  }
`

const SpouseRowMeta = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 12px 20px;
`

/** 혼인 메타 필드(혼인일·서열) — 라벨 + 컨트롤 세로 스택. label 태그 아님(내부에 버튼 여럿). */
const SpouseMetaField = styled.div`
  display: inline-flex;
  flex-direction: column;
  gap: 4px;
`

const SpouseDateLabel = styled.span`
  font-size: ${FONT.eyebrow};
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  text-transform: uppercase;
  letter-spacing: 0.04em;
`

const SpouseRankSelectWrap = styled.div`
  position: relative;
  width: 118px;
`

const SpouseRankSelect = styled.select`
  width: 100%;
  appearance: none;
  padding: 7px 26px 7px 8px;
  font-size: ${FONT.meta};
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.03)' : '#f9fafb'};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  border-radius: ${RADIUS.control};
  cursor: pointer;
  ${mobileInputFontMixin}
  ${({ theme }) => inputFocusMixin(theme)}
  ${softFieldCss()}
`

const SpouseRankCaret = styled.span`
  position: absolute;
  top: 50%;
  right: 7px;
  transform: translateY(-50%);
  pointer-events: none;
  color: ${({ theme }) => theme.colors.text.tertiary};
  display: inline-flex;
`
