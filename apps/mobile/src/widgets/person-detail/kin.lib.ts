import type {
  FamilyLinkInput,
  FamilyLinkKind,
  Person,
  PersonDetail,
} from '@/src/shared/api/types'
import { toSignedYear } from '@/src/shared/lib/date'
import { formatPersonDisplayName } from '@/src/shared/lib/text'

/** 가족을 더할 때 고르는 자리. 친·양은 고른 뒤에 정한다 */
export type KinRole = 'father' | 'mother' | 'spouse' | 'child' | 'sibling'

export const KIN_ROLES: {
  key: KinRole
  label: string
  icon: 'man-outline' | 'woman-outline' | 'heart-outline' | 'happy-outline' | 'people-outline'
  question: string
}[] = [
  { key: 'father', label: '아버지', icon: 'man-outline', question: '아버지는 누구인가요?' },
  { key: 'mother', label: '어머니', icon: 'woman-outline', question: '어머니는 누구인가요?' },
  { key: 'spouse', label: '배우자', icon: 'heart-outline', question: '누구와 혼인했나요?' },
  { key: 'child', label: '자녀', icon: 'happy-outline', question: '자녀는 누구인가요?' },
  { key: 'sibling', label: '형제자매', icon: 'people-outline', question: '형제자매는 누구인가요?' },
]

export const KIN_KIND_LABELS: Record<FamilyLinkKind, string> = {
  father: '아버지',
  mother: '어머니',
  adoptiveFather: '양아버지',
  adoptiveMother: '양어머니',
  spouse: '배우자',
  child: '자녀',
  sibling: '형제자매',
}

export const MARRIAGE_RANKS = [
  { key: 'PRIMARY', label: '정실' },
  { key: 'SECONDARY', label: '계비·후처' },
  { key: 'CONCUBINE', label: '후궁·측실' },
  { key: 'MORGANATIC', label: '귀천상혼' },
  { key: 'COMMON_LAW', label: '사실혼' },
  { key: 'OTHER', label: '그 밖' },
] as const

export const MARRIAGE_END_REASONS = [
  { key: 'DEATH', label: '사별' },
  { key: 'DIVORCE', label: '이혼' },
  { key: 'DEPOSED', label: '쫓겨남' },
  { key: 'ANNULMENT', label: '혼인 무효' },
  { key: 'SEPARATION', label: '별거' },
  { key: 'OTHER', label: '그 밖' },
] as const

export const SIBLING_LINEAGES = [
  { key: 'FULL', label: '부모가 같음' },
  { key: 'PATERNAL_HALF', label: '아버지만 같음' },
  { key: 'MATERNAL_HALF', label: '어머니만 같음' },
  { key: 'ADOPTIVE', label: '입양으로' },
] as const

export type SiblingLineage = (typeof SIBLING_LINEAGES)[number]['key']
export type SpouseRelation = PersonDetail['spouseRelations'][number]

/** 고른 사람 — person이 없으면 그 이름으로 새로 올린다 */
export interface KinChoice {
  name: string
  person: Person | null
}

export const isGender = (
  person: { gender?: string | null } | null | undefined,
  gender: 'MALE' | 'FEMALE',
) => person?.gender?.toUpperCase() === gender

/** from에서 to까지의 햇수. 기원전 1년 다음은 서기 1년이다 */
export function yearsBetween(from: number | null, to: number | null): number | null {
  if (from === null || to === null) return null
  return to - from - (from < 0 && to > 0 ? 1 : 0)
}

export const birthYearOf = (person: Pick<Person, 'birthEra' | 'birthYear'>) =>
  toSignedYear(person.birthEra, person.birthYear)

/** 정실·후궁 같은 말은 그 서열이 붙은 사람 줄에만 보인다 — 남편 줄에 '후궁'이 붙지 않게 */
export function marriageRankLabel(relation: SpouseRelation): string | null {
  const label = MARRIAGE_RANKS.find((rank) => rank.key === relation.marriageRank)?.label
  if (!label || relation.marriageRank === 'OTHER') return null
  const isMutual =
    relation.marriageRank === 'MORGANATIC' || relation.marriageRank === 'COMMON_LAW'
  if (isMutual) return label
  const belongsToSpouse = relation.rankHolderId
    ? relation.rankHolderId === relation.spouse?.id
    : isGender(relation.spouse, 'FEMALE')
  return belongsToSpouse ? label : null
}

type ParentSlot = 'fatherId' | 'motherId' | 'adoptiveFatherId' | 'adoptiveMotherId'

const SLOT_LABELS: Record<ParentSlot, string> = {
  fatherId: '아버지',
  motherId: '어머니',
  adoptiveFatherId: '양아버지',
  adoptiveMotherId: '양어머니',
}

const slotFor = (side: 'father' | 'mother', isAdoptive: boolean): ParentSlot =>
  isAdoptive
    ? side === 'father'
      ? 'adoptiveFatherId'
      : 'adoptiveMotherId'
    : side === 'father'
      ? 'fatherId'
      : 'motherId'

/** 이미 이어진 부모가 다른 사람으로 바뀌면 누구인지 미리 알린다 */
export function replacedParentNotes(
  input: Omit<FamilyLinkInput, 'targetId'>,
  person: PersonDetail,
  target: Person | null,
  nameOf: (id: string) => string,
): string[] {
  if (!target) return []
  const targetName = formatPersonDisplayName(target)
  const noteFor = (slot: ParentSlot, nextId: string | null | undefined) => {
    const currentId = target[slot]
    return currentId && nextId && currentId !== nextId
      ? [`지금 ${targetName}의 ${SLOT_LABELS[slot]}로 이어진 ‘${nameOf(currentId)}’ 자리가 바뀌어요.`]
      : []
  }
  if (input.kind === 'child') {
    const side = input.parentSlot ?? 'father'
    const isAdoptive = Boolean(input.isAdoptive)
    return [
      ...noteFor(slotFor(side, isAdoptive), person.id),
      ...noteFor(
        slotFor(side === 'father' ? 'mother' : 'father', isAdoptive),
        input.otherParentId,
      ),
    ]
  }
  if (input.kind === 'sibling') {
    return [
      ...(input.siblingLineage === 'FULL' || input.siblingLineage === 'PATERNAL_HALF'
        ? noteFor('fatherId', person.fatherId)
        : []),
      ...(input.siblingLineage === 'FULL' || input.siblingLineage === 'MATERNAL_HALF'
        ? noteFor('motherId', person.motherId)
        : []),
    ]
  }
  return []
}

/** 형제자매는 부모를 나눠 가져야 이어진다. 이을 수 없으면 까닭을, 있으면 null */
export function siblingProblem(
  lineage: SiblingLineage,
  person: PersonDetail,
  target: Person | null,
): string | null {
  const fathers = Boolean(person.fatherId || target?.fatherId)
  const mothers = Boolean(person.motherId || target?.motherId)
  const adoptive = Boolean(
    person.adoptiveFatherId ||
    person.adoptiveMotherId ||
    target?.adoptiveFatherId ||
    target?.adoptiveMotherId,
  )
  if (lineage === 'PATERNAL_HALF')
    return fathers ? null : '아버지를 먼저 이으면 아버지가 같은 형제자매로 이을 수 있어요.'
  if (lineage === 'MATERNAL_HALF')
    return mothers ? null : '어머니를 먼저 이으면 어머니가 같은 형제자매로 이을 수 있어요.'
  const canShare = fathers || mothers || (lineage === 'ADOPTIVE' && adoptive)
  return canShare ? null : '부모를 한 분이라도 먼저 이으면 형제자매로 이을 수 있어요.'
}

/** 형제자매로 이으면 함께 갖게 되는 부모 */
export function sharedParentNames(
  lineage: SiblingLineage,
  person: PersonDetail,
  target: Person | null,
  nameOf: (id: string) => string,
): string[] {
  const father = person.fatherId ?? target?.fatherId
  const mother = person.motherId ?? target?.motherId
  return [
    lineage === 'FULL' || lineage === 'PATERNAL_HALF' ? father : null,
    lineage === 'FULL' || lineage === 'MATERNAL_HALF' ? mother : null,
  ].flatMap((id) => (id ? [nameOf(id)] : []))
}

/** 가족에서 뺄 때 무엇이 사라지는지 */
export function unlinkNotice(kind: FamilyLinkKind, name: string): string {
  if (kind === 'spouse')
    return `혼인한 날과 적어 둔 글이 함께 사라져요. ‘${name}’ 기록은 그대로 있어요.`
  if (kind === 'sibling')
    return `‘${name}’에게 이어진 부모가 풀려요. 다른 형제자매와도 떨어지지만, 인물 기록은 그대로 있어요.`
  if (kind === 'child')
    return `‘${name}’의 부모 자리에서 이 인물만 빠져요. 인물 기록은 그대로 있어요.`
  return `이어 둔 것만 풀리고 ‘${name}’ 기록은 그대로 있어요.`
}
