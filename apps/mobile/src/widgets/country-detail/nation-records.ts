import type { Ionicons } from '@expo/vector-icons'
import type {
  DateParts,
  NationDepartment,
  NationLaw,
  NationParty,
  NationScope,
  NationTreaty,
  NationUnit,
} from '@/src/shared/api/nation-records.types'
import type { DateInfoPayload } from '@/src/shared/api/types'
import {
  DEPARTMENT_KINDS,
  isoParts,
  PARTY_POSITIONS,
  toChoices,
  TREATY_TYPES,
  UNIT_TYPES,
} from './nation.lib'

export type NationRecordKind = 'law' | 'party' | 'department' | 'treaty' | 'unit'

/** 서로 다른 기록을 한 창에서 적을 수 있게 맞춘 모양 */
export interface NationRecordDraft {
  id: string
  name: string
  choice: string | null
  start: DateParts | null
  end: DateParts | null
  story: string | null
}

export interface RecordChange {
  name: string
  choice?: string | null
  start?: DateInfoPayload | null
  startIso?: string | null
  end?: DateInfoPayload | null
  endIso?: string | null
  story?: string | null
}

interface RecordForm {
  path: '/laws' | '/political-parties' | '/administration-departments' | '/treaties' | '/military-units'
  icon: keyof typeof Ionicons.glyphMap
  /** '법령 적기'처럼 쓰는 이름 */
  noun: string
  nameLabel: string
  namePlaceholder: string
  choiceLabel: string
  /** 법령의 갈래는 서버 목록에서 온다 */
  choices: { key: string; label: string }[]
  choiceRequired: boolean
  startLabel: string
  endLabel: string | null
  /** 날짜 글 하나로만 담는 기록 — 1000년보다 앞선 때를 못 담는다 */
  isoDates: boolean
  startRequired: boolean
  storyLabel: string
  storyPlaceholder: string
  toBody: (change: RecordChange) => Record<string, unknown>
}

export const RECORD_FORMS: Record<NationRecordKind, RecordForm> = {
  law: {
    path: '/laws',
    icon: 'reader-outline',
    noun: '법령',
    nameLabel: '무슨 법인가요',
    namePlaceholder: '예: 1791년 헌법',
    choiceLabel: '갈래',
    choices: [],
    choiceRequired: false,
    startLabel: '시행',
    endLabel: '폐지',
    isoDates: true,
    startRequired: false,
    storyLabel: '무엇을 정했나요',
    storyPlaceholder: '누가 왜 만들었고 무엇이 달라졌는지',
    toBody: ({ name, choice, startIso, endIso, story }) => ({
      name,
      lawTypeId: choice,
      startDate: startIso,
      endDate: endIso,
      summary: story,
    }),
  },
  party: {
    path: '/political-parties',
    icon: 'megaphone-outline',
    noun: '정당',
    nameLabel: '정당 이름',
    namePlaceholder: '예: 독일 사회민주당',
    choiceLabel: '어느 쪽인가요',
    choices: toChoices(PARTY_POSITIONS),
    choiceRequired: false,
    startLabel: '창당',
    endLabel: '해산',
    isoDates: false,
    startRequired: false,
    storyLabel: '어떤 정당인가요',
    storyPlaceholder: '누가 모여 무엇을 내세웠는지',
    toBody: ({ name, choice, start, end, story }) => ({
      name,
      position: choice,
      founded: start,
      dissolved: end,
      description: story,
    }),
  },
  department: {
    path: '/administration-departments',
    icon: 'business-outline',
    noun: '기관',
    nameLabel: '기관 이름',
    namePlaceholder: '예: 외무부, 이조',
    choiceLabel: '갈래',
    choices: toChoices(DEPARTMENT_KINDS),
    choiceRequired: true,
    startLabel: '설치',
    endLabel: '폐지',
    isoDates: false,
    startRequired: false,
    storyLabel: '무슨 일을 했나요',
    storyPlaceholder: '맡은 일과 내력',
    toBody: ({ name, choice, start, end, story }) => ({
      name,
      kind: choice,
      establishedInfo: start,
      abolishedInfo: end,
      description: story,
    }),
  },
  treaty: {
    path: '/treaties',
    icon: 'document-text-outline',
    noun: '조약',
    nameLabel: '조약 이름',
    namePlaceholder: '예: 베르사유 조약',
    choiceLabel: '갈래',
    choices: toChoices(TREATY_TYPES),
    choiceRequired: true,
    startLabel: '서명',
    endLabel: null,
    isoDates: true,
    startRequired: true,
    storyLabel: '무엇을 약속했나요',
    storyPlaceholder: '서로 무엇을 주고받기로 했는지',
    toBody: ({ name, choice, startIso, story }) => ({
      name,
      type: choice,
      signDate: startIso,
      summary: story,
    }),
  },
  unit: {
    path: '/military-units',
    icon: 'shield-outline',
    noun: '부대',
    nameLabel: '부대 이름',
    namePlaceholder: '예: 제1군, 대서양 함대',
    choiceLabel: '얼마나 큰가요',
    choices: toChoices(UNIT_TYPES),
    choiceRequired: false,
    startLabel: '창설',
    endLabel: '해체',
    isoDates: false,
    startRequired: false,
    storyLabel: '어떤 부대인가요',
    storyPlaceholder: '어디서 무엇을 맡았는지',
    toBody: ({ name, choice, start, end, story }) => ({
      name,
      unitType: choice,
      establishedInfo: start,
      disbandedInfo: end,
      description: story,
    }),
  },
}

export const ownerOf = ({ id, isHistorical }: NationScope) =>
  isHistorical ? { historicalCountryId: id } : { countryId: id }

export const lawDraft = (law: NationLaw): NationRecordDraft => ({
  id: law.id,
  name: law.name,
  choice: law.lawType?.id ?? null,
  start: isoParts(law.startDate),
  end: isoParts(law.endDate),
  story: law.summary ?? null,
})

export const partyFounded = (party: NationParty): DateParts => ({
  era: party.foundedEra ?? null,
  year: party.foundedYear ?? null,
  month: party.foundedMonth,
  day: party.foundedDay,
})
export const partyDissolved = (party: NationParty): DateParts => ({
  era: party.dissolvedEra ?? null,
  year: party.dissolvedYear ?? null,
  month: party.dissolvedMonth,
  day: party.dissolvedDay,
})
export const partyDraft = (party: NationParty): NationRecordDraft => ({
  id: party.id,
  name: party.name,
  choice: party.position ?? null,
  start: partyFounded(party),
  end: partyDissolved(party),
  story: party.description ?? null,
})

export const departmentDraft = (department: NationDepartment): NationRecordDraft => ({
  id: department.id,
  name: department.name,
  choice: department.kind,
  start: department.established ?? null,
  end: department.abolished ?? null,
  story: department.description ?? null,
})

export const treatyDraft = (treaty: NationTreaty): NationRecordDraft => ({
  id: treaty.id,
  name: treaty.name,
  choice: treaty.type,
  start: isoParts(treaty.signDate),
  end: null,
  story: treaty.summary ?? null,
})

export const unitStart = (unit: NationUnit): DateParts => ({
  era: unit.establishedEra ?? null,
  year: unit.establishedYear ?? null,
  month: unit.establishedMonth,
  day: unit.establishedDay,
})
export const unitEnd = (unit: NationUnit): DateParts => ({
  era: unit.disbandedEra ?? null,
  year: unit.disbandedYear ?? null,
  month: unit.disbandedMonth,
  day: unit.disbandedDay,
})
export const unitDraft = (unit: NationUnit): NationRecordDraft => ({
  id: unit.id,
  name: unit.name,
  choice: unit.unitType ?? null,
  start: unitStart(unit),
  end: unitEnd(unit),
  story: unit.description ?? null,
})
