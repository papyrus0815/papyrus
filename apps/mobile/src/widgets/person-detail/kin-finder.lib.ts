import type { FamilyCandidate } from '@/src/shared/api/person-assist.types'
import type {
  CreatePersonPayload,
  DateInfoPayload,
  FamilyLinkInput,
  FamilyLinkKind,
  Person,
  PersonDetail,
} from '@/src/shared/api/types'
import { formatPersonLifespan, toSignedYear } from '@/src/shared/lib/date'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
import type { AiPick } from '@/src/widgets/event-detail/ai-picks-sheet'
import {
  birthYearOf,
  isGender,
  KIN_KIND_LABELS,
  MARRIAGE_RANKS,
  replacedParentNotes,
  SIBLING_LINEAGES,
  siblingProblem,
} from './kin.lib'

export interface KinPick extends AiPick {
  candidate: FamilyCandidate
  /** null이면 새로 올려서 잇는다 */
  target: Person | null
}

const GROUPS: Record<FamilyLinkKind, string> = {
  father: '부모',
  mother: '부모',
  adoptiveFather: '부모',
  adoptiveMother: '부모',
  spouse: '배우자',
  child: '자녀',
  sibling: '형제자매',
}

/** 형제자매는 부모가 이어져 있어야 하므로 부모부터 잇는다 */
export const KIN_LINK_ORDER: FamilyLinkKind[] = [
  'father',
  'mother',
  'adoptiveFather',
  'adoptiveMother',
  'spouse',
  'child',
  'sibling',
]

/** 고를 수 없는 줄에 거는 열쇠 — 어떤 줄의 key와도 같지 않다 */
const NOT_YET = 'not-yet'

const formatYear = (year: number) => (year < 0 ? `기원전 ${-year}년` : `${year}년`)

const toDateInfo = (year: number | null): DateInfoPayload | null =>
  year === null ? null : { era: year < 0 ? 'BC' : 'AD', year: Math.abs(year) }

const isNear = (left: number | null, right: number | null) =>
  left !== null && right !== null && Math.abs(left - right) <= 1

/** 이름은 달라도 태어나고 죽은 해가 모두 같으면 같은 사람일 수 있다 */
const livedAlike = (candidate: FamilyCandidate, person: Person) =>
  isNear(candidate.birthYear, birthYearOf(person)) &&
  isNear(candidate.deathYear, toSignedYear(person.deathEra, person.deathYear)) &&
  !(candidate.gender && person.gender && !isGender(person, candidate.gender))

/** 이름의 한 토막이라도 같은가 — '카를로 2세'와 '카페-앙주 카를로' */
function sharesName(candidate: FamilyCandidate, person: Person): boolean {
  const wordsOf = (...names: (string | null)[]) =>
    names
      .join(' ')
      .toLowerCase()
      .split(/[\s·\-(),]+/)
      .filter((word) => word.length >= 2 && !/^\d+세$/.test(word))
  // 성은 온 집안이 같으므로 견주지 않는다
  const given = new Set(
    wordsOf(candidate.name, candidate.originalName).filter(
      (word) => word !== candidate.surname?.toLowerCase(),
    ),
  )
  return wordsOf(person.name, person.originalName).some((word) => given.has(word))
}

export function kinLinkInput(
  person: PersonDetail,
  candidate: FamilyCandidate,
): Omit<FamilyLinkInput, 'targetId'> {
  if (candidate.role === 'spouse') {
    return {
      kind: 'spouse',
      marriageRank: candidate.marriageRank,
      note: candidate.evidence,
      ...(candidate.marriageYear === null
        ? {}
        : { marriageStart: toDateInfo(candidate.marriageYear) }),
    }
  }
  if (candidate.role === 'child') {
    return {
      kind: 'child',
      isAdoptive: candidate.isAdoptive,
      parentSlot: isGender(person, 'FEMALE') ? 'mother' : 'father',
    }
  }
  if (candidate.role === 'sibling')
    return { kind: 'sibling', siblingLineage: candidate.siblingLineage ?? 'FULL' }
  return { kind: candidate.role }
}

/** 이름에서 성을 떼어 낸다. 성이 앞뒤 어디에도 없으면 통째로 둔다 */
function splitName({
  name,
  surname,
}: FamilyCandidate): Pick<CreatePersonPayload, 'name' | 'surname' | 'nameDisplayOrder'> {
  const full = name.trim()
  const family = surname?.trim()
  if (!family || family === full) return { name: full }
  if (full.endsWith(` ${family}`))
    return {
      name: full.slice(0, -family.length).trim(),
      surname: family,
      nameDisplayOrder: 'western',
    }
  if (full.startsWith(family))
    return {
      name: full.slice(family.length).trim(),
      surname: family,
      nameDisplayOrder: 'korean',
    }
  return { name: full }
}

export function newKinPayload(
  person: PersonDetail,
  candidate: FamilyCandidate,
): CreatePersonPayload {
  const { role } = candidate
  // 어머니와 배우자는 다른 나라에서 온 일이 많아 비워 둔다
  const sharesNation = role !== 'mother' && role !== 'spouse'
  const nation = sharesNation ? person.country : null
  return {
    ...splitName(candidate),
    originalName: candidate.originalName,
    gender:
      role === 'father' || role === 'adoptiveFather'
        ? 'MALE'
        : role === 'mother' || role === 'adoptiveMother'
          ? 'FEMALE'
          : candidate.gender,
    birth: toDateInfo(candidate.birthYear),
    death: toDateInfo(candidate.deathYear),
    countryId: nation && !nation.isHistorical ? nation.id : null,
    historicalCountryId: nation?.isHistorical ? nation.id : null,
  }
}

function lifeOf({ birthYear, deathYear }: FamilyCandidate): string | null {
  if (birthYear === null && deathYear === null) return null
  return `${birthYear === null ? '?' : formatYear(birthYear)} – ${deathYear === null ? '?' : formatYear(deathYear)}`
}

export function toKinPicks(
  person: PersonDetail,
  persons: readonly Person[],
  candidates: readonly FamilyCandidate[],
  linkedIds: ReadonlySet<string>,
): KinPick[] {
  const slots: Partial<Record<FamilyLinkKind, string | null | undefined>> = {
    father: person.fatherId ?? person.father?.id,
    mother: person.motherId ?? person.mother?.id,
    adoptiveFather: person.adoptiveFatherId ?? person.adoptiveFather?.id,
    adoptiveMother: person.adoptiveMotherId ?? person.adoptiveMother?.id,
  }
  const nameOf = (id: string) => {
    if (id === person.id) return formatPersonDisplayName(person)
    const found = persons.find((item) => item.id === id)
    return found ? formatPersonDisplayName(found) : '이미 이어진 사람'
  }
  const isParentFound = (role: 'father' | 'mother') =>
    candidates.some(
      (candidate) => candidate.role === role && candidate.status !== 'LINKED',
    ) && !slots[role]

  const seen = new Set<string>()
  const picks: KinPick[] = []
  for (const candidate of candidates) {
    if (candidate.status === 'LINKED') continue
    const label = candidate.role === 'child' && candidate.isAdoptive
      ? '양자녀'
      : KIN_KIND_LABELS[candidate.role]
    const slotHolder = slots[candidate.role]
    const named = candidate.matches.flatMap(
      (match) => persons.find((item) => item.id === match.personId) ?? [],
    )
    const alike =
      named.length > 0
        ? []
        : persons.filter(
            (item) =>
              item.id !== person.id &&
              livedAlike(candidate, item) &&
              // 이름이 아주 다르면 해가 꼭 맞거나 이미 가족일 때만 의심한다
              (sharesName(candidate, item) ||
                linkedIds.has(item.id) ||
                (candidate.birthYear === birthYearOf(item) &&
                  candidate.deathYear === toSignedYear(item.deathEra, item.deathYear))),
          )
    // 다르게 불렀을 뿐 이미 가족인 사람이다
    if ([...named, ...alike].some((item) => linkedIds.has(item.id))) continue
    // 부모 자리가 찼는데 목록에 없는 이름이면 같은 사람을 달리 부른 것이기 쉽다
    if (named.length + alike.length === 0 && slotHolder) continue

    // 살던 때만 같으면 남남일 수도 있으니 새로 올리는 줄도 함께 보인다
    const mayBeNew =
      named.length === 0 && !alike.some((item) => sharesName(candidate, item)) && !slotHolder
    const targets: (Person | null)[] = [...named, ...alike, ...(mayBeNew ? [null] : [])]
    for (const target of targets) {
      const targetName = target ? formatPersonDisplayName(target) : candidate.name
      const seenKey = target?.id ?? `${candidate.role}:${candidate.name}`
      if (seen.has(seenKey)) continue
      seen.add(seenKey)

      const replaced = [
        ...(slotHolder
          ? [`지금 ${label}로 이어진 ‘${nameOf(slotHolder)}’ 자리가 바뀌어요.`]
          : []),
        ...replacedParentNotes(kinLinkInput(person, candidate), person, target, nameOf),
      ]
      const lineage = candidate.siblingLineage ?? 'FULL'
      const isParentMissing =
        candidate.role === 'sibling' && siblingProblem(lineage, person, target) !== null
      const neededParent =
        lineage === 'MATERNAL_HALF' || !isParentFound('father') ? 'mother' : 'father'
      const isSexUnknown =
        candidate.role === 'child' &&
        !isGender(person, 'MALE') &&
        !isGender(person, 'FEMALE')
      const rank = MARRIAGE_RANKS.find((item) => item.key === candidate.marriageRank)
      const isGuess = targets.length > 1 || alike.length > 0

      picks.push({
        key: `${candidate.role}:${seenKey}`,
        group: GROUPS[candidate.role],
        title: targetName,
        confirmLabel: `${label} · ${targetName}${target ? '' : ' (새 인물)'}`,
        unpicked: isGuess || replaced.length > 0,
        requires: isSexUnknown
          ? NOT_YET
          : isParentMissing
            ? (picks.find((pick) => pick.candidate.role === neededParent)?.key ?? NOT_YET)
            : undefined,
        detail: [
          [
            label,
            candidate.role === 'sibling' && lineage !== 'FULL'
              ? SIBLING_LINEAGES.find((item) => item.key === lineage)?.label
              : null,
            // 남편 줄에 '후궁'이 붙지 않게
            candidate.gender === 'FEMALE' && rank?.key !== 'OTHER' ? rank?.label : null,
            candidate.marriageYear === null
              ? null
              : `${formatYear(candidate.marriageYear)} 혼인`,
            target ? formatPersonLifespan(target) : lifeOf(candidate),
          ]
            .filter(Boolean)
            .join(' · '),
          // 남남일 수 있는 줄에 다른 사람의 이야기를 붙이지 않는다
          target && alike.length > 0 ? null : candidate.evidence,
          target
            ? null
            : alike.length > 0
              ? '살던 때가 같은 위의 사람이 아니라면, 이 이름으로 새로 올려요.'
              : '목록에 없어서 새로 올려요.',
          target && alike.length > 0
            ? `AI가 찾은 이름은 ‘${candidate.name}’, 살던 때가 같아요. 같은 사람일 때만 골라 주세요.`
            : named.length > 1
              ? '이름이 같은 사람이 여럿이에요. 맞는 사람만 골라 주세요.'
              : null,
          ...replaced,
          isSexUnknown
            ? '이 인물의 성별을 먼저 적으면 이을 수 있어요.'
            : isParentMissing
              ? siblingProblem(lineage, person, target)
              : null,
        ]
          .filter(Boolean)
          .join('\n'),
        candidate,
        target,
      })
    }
  }
  return picks
}
