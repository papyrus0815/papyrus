/**
 * 가족 AI 찾기의 순수 규칙 — AI가 준 이름을 DB 인물과 맞추고(생몰·성별로 걸러) 상태를 정한다.
 * DB·모델 호출이 없어 단위 테스트로 묶는다(ai-person-family.service.ts가 쓴다).
 */
import type {
  PersonFamilyCandidateStatus,
  PersonFamilyMatchDto,
  PersonFamilyRole,
} from './ai-person-family.types'

export interface FamilyPersonRow {
  id: string
  name: string
  surname: string | null
  middleName: string | null
  nameDisplayOrder: string | null
  originalName: string | null
  gender: string | null
  birthEra: string | null
  birthDate: Date | null
  deathEra: string | null
  deathDate: Date | null
  fatherId: string | null
  motherId: string | null
  adoptiveFatherId: string | null
  adoptiveMotherId: string | null
  nicknames: Array<{ nickname: string }>
  GovernmentTenures: Array<{ regnalName: string | null }>
}

/** AI가 준 가족 한 사람 */
export interface AiFamilyMention {
  role: PersonFamilyRole
  name: string
  originalName: string | null
  /** 다른 표기(예: 샤를 2세 / 카를 2세) — DB 표기가 달라도 맞추려고 */
  aliases: string[]
  birthYear: number | null
  deathYear: number | null
  evidence: string | null
  marriageRank: string | null
  siblingLineage: 'FULL' | 'PATERNAL_HALF' | 'MATERNAL_HALF' | 'ADOPTIVE' | null
  isAdoptive: boolean
}

export interface EgoFamilyContext {
  id: string
  gender: string | null
  birthSigned: number | null
  deathSigned: number | null
  fatherId: string | null
  motherId: string | null
  adoptiveFatherId: string | null
  adoptiveMotherId: string | null
  spouseIds: Set<string>
  childIds: Set<string>
  siblingIds: Set<string>
}

export function normalizePersonName(raw: string): string {
  return raw.replace(/\s+/g, '').replace(/[()（）·\-.,]/g, '').toLowerCase()
}

/** 기원전은 음수 */
export function signedYearOf(date: Date | null, era: string | null): number | null {
  if (!date) return null
  const year = date.getUTCFullYear()
  return era === 'BC' ? -year : year
}

function yearText(signed: number): string {
  return signed < 0 ? `기원전 ${-signed}` : String(signed)
}

export function lifeLabelFromYears(birth: number | null, death: number | null): string | null {
  if (birth == null && death == null) return null
  return `${birth != null ? yearText(birth) : '?'}–${death != null ? yearText(death) : ''}`
}

export function displayNameOf(row: Pick<FamilyPersonRow, 'name' | 'surname' | 'middleName' | 'nameDisplayOrder'>): string {
  if (row.nameDisplayOrder === 'western') {
    return [row.name, row.middleName, row.surname].filter(Boolean).join(' ') || row.name
  }
  return `${row.surname ?? ''}${row.name}` || row.name
}

export function toMatchDto(row: FamilyPersonRow): PersonFamilyMatchDto {
  return {
    personId: row.id,
    name: displayNameOf(row),
    lifeLabel: lifeLabelFromYears(
      signedYearOf(row.birthDate, row.birthEra),
      signedYearOf(row.deathDate, row.deathEra),
    ),
    gender: row.gender,
  }
}

/** 한 인물이 불릴 수 있는 이름들(정규화) — 성+이름, 서양식 순서, 원어, 별칭, 왕호 */
export function nameKeysOf(row: FamilyPersonRow): Set<string> {
  return new Set(
    [
      `${row.surname ?? ''}${row.name}`,
      [row.name, row.middleName, row.surname].filter(Boolean).join(' '),
      `${row.name}${row.surname ?? ''}`,
      row.surname ? '' : row.name,
      row.originalName ?? '',
      ...row.nicknames.map((item) => item.nickname),
      ...row.GovernmentTenures.map((tenure) => tenure.regnalName ?? ''),
    ]
      .map(normalizePersonName)
      .filter((key) => key.length >= 2),
  )
}

/** DB에서 후보를 넓게 찾을 조건 — 이름 통째로, 띄어 쓴 조각, 한글 이름은 성/이름으로 나눠 */
export function searchClausesFor(
  mention: Pick<AiFamilyMention, 'name' | 'originalName'> & { aliases?: string[] },
): Array<Record<string, unknown>> {
  const clauses: Array<Record<string, unknown>> = [
    ...(mention.aliases ?? []).flatMap((alias) => searchClausesFor({ name: alias, originalName: null })),
  ]
  const compact = mention.name.replace(/\s+/g, '')
  const pushContains = (token: string) => {
    if (token.length < 2) return
    clauses.push(
      { name: { contains: token } },
      { originalName: { contains: token } },
      { nicknames: { some: { nickname: { contains: token } } } },
      { GovernmentTenures: { some: { regnalName: { contains: token } } } },
    )
  }
  pushContains(compact)
  for (const part of mention.name.split(/\s+/)) if (part !== compact) pushContains(part)
  if (/^[가-힣]{2,4}$/.test(compact)) {
    clauses.push({ surname: compact.slice(0, 1), name: compact.slice(1) })
    if (compact.length >= 3) clauses.push({ surname: compact.slice(0, 2), name: compact.slice(2) })
  }
  if (mention.originalName && mention.originalName.trim().length >= 2) {
    clauses.push({ originalName: { contains: mention.originalName.trim() } })
  }
  return clauses
}

/** 그 관계로 말이 되는가 — 성별, 부모·자녀의 나이 차, AI가 준 생년과의 차이 */
export function isPlausibleForRole(
  role: PersonFamilyRole,
  row: FamilyPersonRow,
  ego: Pick<EgoFamilyContext, 'birthSigned' | 'deathSigned' | 'gender'>,
  mention: Pick<AiFamilyMention, 'birthYear'>,
): boolean {
  const gender = (row.gender ?? '').toUpperCase()
  if ((role === 'father' || role === 'adoptiveFather') && gender === 'FEMALE') return false
  if ((role === 'mother' || role === 'adoptiveMother') && gender === 'MALE') return false

  const birth = signedYearOf(row.birthDate, row.birthEra)
  const death = signedYearOf(row.deathDate, row.deathEra)
  if (mention.birthYear != null && birth != null && Math.abs(mention.birthYear - birth) > 5) return false

  const egoBirth = ego.birthSigned
  if (egoBirth == null) return true
  if (role === 'father' || role === 'mother' || role === 'adoptiveFather' || role === 'adoptiveMother') {
    if (birth != null && (egoBirth - birth < 12 || egoBirth - birth > 80)) return false
    if (role === 'mother' && death != null && death < egoBirth) return false
    if (role === 'father' && death != null && death + 1 < egoBirth) return false
  } else if (role === 'child') {
    if (birth != null && (birth - egoBirth < 12 || birth - egoBirth > 80)) return false
  } else if (role === 'sibling') {
    if (birth != null && Math.abs(birth - egoBirth) > 40) return false
  } else if (role === 'spouse') {
    if (birth != null && Math.abs(birth - egoBirth) > 60) return false
  }
  return true
}

/** 이름이 같고 그 관계로 말이 되는 DB 인물 */
export function matchingRowsFor(
  mention: AiFamilyMention,
  rows: FamilyPersonRow[],
  ego: EgoFamilyContext,
): FamilyPersonRow[] {
  const keys = new Set(
    [mention.name, mention.originalName ?? '', ...mention.aliases]
      .map(normalizePersonName)
      .filter((key) => key.length >= 2),
  )
  return rows.filter((row) => {
    if (row.id === ego.id) return false
    const rowKeys = nameKeysOf(row)
    if (![...keys].some((key) => rowKeys.has(key))) return false
    return isPlausibleForRole(mention.role, row, ego, mention)
  })
}

export interface ClassifiedCandidate {
  status: PersonFamilyCandidateStatus
  matches: FamilyPersonRow[]
  /** CONFLICT일 때 지금 그 자리의 인물 id */
  currentId: string | null
}

/** 맞춘 인물과 지금 이어진 가족을 견줘 상태를 정한다 */
export function classifyCandidate(
  mention: AiFamilyMention,
  matches: FamilyPersonRow[],
  ego: EgoFamilyContext,
): ClassifiedCandidate {
  const top = matches.slice(0, 3)
  const singleSlot: Partial<Record<PersonFamilyRole, string | null>> = {
    father: ego.fatherId,
    mother: ego.motherId,
    adoptiveFather: ego.adoptiveFatherId,
    adoptiveMother: ego.adoptiveMotherId,
  }
  const linkedIds =
    mention.role in singleSlot
      ? new Set([singleSlot[mention.role]].filter((id): id is string => Boolean(id)))
      : mention.role === 'spouse'
        ? ego.spouseIds
        : mention.role === 'child'
          ? ego.childIds
          : ego.siblingIds
  const linked = top.find((row) => linkedIds.has(row.id))
  if (linked) return { status: 'LINKED', matches: [linked], currentId: null }
  if (top.length === 0) return { status: 'UNREGISTERED', matches: [], currentId: null }

  const slotHolder = singleSlot[mention.role]
  if (slotHolder) return { status: 'CONFLICT', matches: top, currentId: slotHolder }
  if (top.length > 1) return { status: 'AMBIGUOUS', matches: top, currentId: null }

  const only = top[0]
  if (mention.role === 'child') {
    const egoIsMother = (ego.gender ?? '').toUpperCase() === 'FEMALE'
    const slotId = mention.isAdoptive
      ? egoIsMother
        ? only.adoptiveMotherId
        : only.adoptiveFatherId
      : egoIsMother
        ? only.motherId
        : only.fatherId
    if (slotId && slotId !== ego.id) return { status: 'CONFLICT', matches: top, currentId: slotId }
  }
  if (mention.role === 'sibling') {
    const lineage = mention.siblingLineage ?? 'FULL'
    const fatherClash =
      lineage !== 'MATERNAL_HALF' && lineage !== 'ADOPTIVE' && ego.fatherId && only.fatherId && only.fatherId !== ego.fatherId
    const motherClash =
      lineage !== 'PATERNAL_HALF' && lineage !== 'ADOPTIVE' && ego.motherId && only.motherId && only.motherId !== ego.motherId
    if (fatherClash) return { status: 'CONFLICT', matches: top, currentId: only.fatherId }
    if (motherClash) return { status: 'CONFLICT', matches: top, currentId: only.motherId }
  }
  return { status: 'MATCHED', matches: top, currentId: null }
}

const ROLE_SET = new Set<PersonFamilyRole>([
  'father',
  'mother',
  'adoptiveFather',
  'adoptiveMother',
  'spouse',
  'child',
  'sibling',
])
const RANKS = new Set(['PRIMARY', 'SECONDARY', 'CONCUBINE', 'MORGANATIC', 'COMMON_LAW', 'OTHER'])
const LINEAGES = new Set(['FULL', 'PATERNAL_HALF', 'MATERNAL_HALF', 'ADOPTIVE'])

function toYear(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number.parseInt(value, 10) : NaN
  return Number.isFinite(parsed) && parsed !== 0 && Math.abs(parsed) < 3000 ? Math.trunc(parsed) : null
}

function toText(value: unknown, max: number): string | null {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null
}

/** 모델 응답 JSON → 가족 목록. 이름 없는 사람·'미상' 같은 이름은 버린다 */
export function parseAiFamily(text: string): AiFamilyMention[] | null {
  const cleaned = text
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  let parsed: unknown
  try {
    parsed = JSON.parse(cleaned)
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object') return null
  const members = (parsed as { members?: unknown }).members
  if (!Array.isArray(members)) return null
  const seen = new Set<string>()
  const result: AiFamilyMention[] = []
  for (const raw of members) {
    if (!raw || typeof raw !== 'object') continue
    const item = raw as Record<string, unknown>
    const role = String(item.role ?? '') as PersonFamilyRole
    const name = toText(item.name, 60)
    if (!ROLE_SET.has(role) || !name || /미상|불명|unknown/i.test(name)) continue
    const dedupeKey = `${role}:${normalizePersonName(name)}`
    if (seen.has(dedupeKey)) continue
    seen.add(dedupeKey)
    const rank = String(item.marriageRank ?? '').toUpperCase()
    const lineage = String(item.siblingLineage ?? '').toUpperCase()
    result.push({
      role,
      name,
      originalName: toText(item.originalName, 100),
      aliases: Array.isArray(item.aliases)
        ? item.aliases
            .map((alias) => toText(alias, 60))
            .filter((alias): alias is string => Boolean(alias))
            .slice(0, 3)
        : [],
      birthYear: toYear(item.birthYear),
      deathYear: toYear(item.deathYear),
      evidence: toText(item.evidence, 300),
      marriageRank: role === 'spouse' && RANKS.has(rank) ? rank : null,
      siblingLineage:
        role === 'sibling'
          ? LINEAGES.has(lineage)
            ? (lineage as AiFamilyMention['siblingLineage'])
            : 'FULL'
          : null,
      isAdoptive: role === 'child' && item.isAdoptive === true,
    })
  }
  return result
}
