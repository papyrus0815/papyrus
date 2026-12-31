import type { PersonDetail, PersonTenure } from '@/src/shared/api/types'
import { parseEventIsoDate, toSignedYear } from '@/src/shared/lib/date'

export interface CodeLabel {
  key: string
  label: string
}

/** 새 직책을 올릴 때 고르는 갈래 */
export const POSITION_KINDS: (CodeLabel & { isMonarchical?: boolean })[] = [
  { key: 'MONARCH', label: '임금·군주', isMonarchical: true },
  { key: 'HEAD_OF_STATE', label: '국가 원수' },
  { key: 'HEAD_OF_GOVERNMENT', label: '정부 수반' },
  { key: 'CABINET_MINISTER', label: '장관·대신' },
  { key: 'VICE_MINISTER', label: '차관' },
  { key: 'LEGISLATOR', label: '의원' },
  { key: 'JUDICIARY', label: '판사' },
  { key: 'LOCAL_GOVERNMENT', label: '지방관' },
  { key: 'DIPLOMATIC_POST', label: '외교관' },
  { key: 'MILITARY_COMMANDER', label: '군 지휘관' },
  { key: 'REGENT', label: '섭정' },
  { key: 'HEIR_APPARENT', label: '후계자' },
  { key: 'ROYAL_NOBLE_TITLE', label: '작위' },
  { key: 'OTHER', label: '그 밖' },
]

const KIND_LABELS: Record<string, string> = {
  ...Object.fromEntries(POSITION_KINDS.map((kind) => [kind.key, kind.label])),
  DEPUTY_HEAD_OF_STATE: '부원수',
  SPECIAL_POSITION: '특별한 자리',
}

export const positionKindLabel = (positionType: string, isMonarchical: boolean) =>
  isMonarchical ? '임금·군주' : (KIND_LABELS[positionType] ?? '그 밖')

const MONARCH_STARTS: CodeLabel[] = [
  { key: 'HEREDITARY', label: '물려받음' },
  { key: 'ELECTIVE_MONARCHY', label: '뽑힘' },
  { key: 'CONQUEST', label: '정복' },
  { key: 'RESTORATION', label: '다시 오름' },
  { key: 'TREATY', label: '조약' },
  { key: 'COUP', label: '정변·혁명' },
  { key: 'OTHER', label: '그 밖' },
]
const OFFICE_STARTS: CodeLabel[] = [
  { key: 'APPOINTMENT', label: '임명' },
  { key: 'DIRECT_ELECTION', label: '직접 선거' },
  { key: 'INDIRECT_ELECTION', label: '간접 선거' },
  { key: 'PARLIAMENTARY_ELECTION', label: '의회에서 뽑힘' },
  { key: 'COUP', label: '정변·혁명' },
  { key: 'OTHER', label: '그 밖' },
]
const MONARCH_ENDS: CodeLabel[] = [
  { key: 'DEATH_IN_OFFICE', label: '재위 중 사망' },
  { key: 'ABDICATION', label: '스스로 물러남' },
  { key: 'SUCCESSION_TRANSFER', label: '물려줌' },
  { key: 'REMOVAL', label: '폐위' },
  { key: 'OVERTHROWN', label: '쫓겨남' },
  { key: 'WAR_DEFEAT', label: '전쟁에 져서' },
  { key: 'STATE_DISSOLVED', label: '나라가 사라짐' },
  { key: 'OTHER', label: '그 밖' },
]
const OFFICE_ENDS: CodeLabel[] = [
  { key: 'TERM_COMPLETED', label: '임기를 마침' },
  { key: 'RESIGNATION', label: '사임' },
  { key: 'REMOVAL', label: '해임' },
  { key: 'IMPEACHMENT', label: '탄핵' },
  { key: 'DEATH_IN_OFFICE', label: '재임 중 사망' },
  { key: 'OVERTHROWN', label: '쫓겨남' },
  { key: 'STATE_DISSOLVED', label: '나라가 사라짐' },
  { key: 'OTHER', label: '그 밖' },
]

/** 이미 적힌 값이 갈래에 없는 말이어도 사라져 보이지 않게 끼워 넣는다 */
const withCurrent = (own: CodeLabel[], other: CodeLabel[], current?: string | null) => {
  if (!current || own.some((item) => item.key === current)) return own
  const extra = other.find((item) => item.key === current)
  return extra ? [extra, ...own] : own
}

export const startChoices = (isMonarchical: boolean, current?: string | null) =>
  isMonarchical
    ? withCurrent(MONARCH_STARTS, OFFICE_STARTS, current)
    : withCurrent(OFFICE_STARTS, MONARCH_STARTS, current)

export const endChoices = (isMonarchical: boolean, current?: string | null) =>
  isMonarchical
    ? withCurrent(MONARCH_ENDS, OFFICE_ENDS, current)
    : withCurrent(OFFICE_ENDS, MONARCH_ENDS, current)

export const endReasonLabel = (tenure: PersonTenure) =>
  tenure.endReason && tenure.endReason !== 'OTHER'
    ? (endChoices(tenure.isMonarchical, tenure.endReason).find(
        (item) => item.key === tenure.endReason,
      )?.label ?? null)
    : null

export const tenureTitle = (tenure: PersonTenure) =>
  tenure.title ||
  tenure.positionDefinition?.title ||
  (tenure.isMonarchical ? '군주' : '직위')

/** 재위와 재임을 한 줄로 — 오래된 자리부터 */
export function tenuresOf(person: PersonDetail): PersonTenure[] {
  const startKey = (tenure: PersonTenure) => {
    const parsed = tenure.startYear ? null : parseEventIsoDate(tenure.startDate)
    const year = toSignedYear(
      tenure.startEra ?? parsed?.era,
      tenure.startYear ?? parsed?.year,
    )
    const month = tenure.startMonth ?? parsed?.month ?? 0
    return year === null
      ? Number.POSITIVE_INFINITY
      : year * 10000 + month * 100 + (tenure.startDay ?? parsed?.day ?? 0)
  }
  return [...(person.sovereignReigns ?? []), ...(person.governmentPositions ?? [])]
    .map((tenure) => ({ tenure, key: startKey(tenure) }))
    .sort((left, right) => (left.key === right.key ? 0 : left.key - right.key))
    .map(({ tenure }) => tenure)
}

/** '아카이아 공국' + '공국 군주'처럼 맞닿은 말이 같으면 한 번만 쓴다 */
export function joinRealmTitle(realm: string | null | undefined, title: string): string {
  if (!realm) return title
  const lastRealmWord = realm.split(' ').at(-1)
  const [firstTitleWord, ...restWords] = title.split(' ')
  return restWords.length > 0 && firstTitleWord === lastRealmWord
    ? `${realm} ${restWords.join(' ')}`
    : `${realm} ${title}`
}
