import type {
  GovernmentHeadTenureInCabinetList,
  RegnalEraDto,
} from '@/shared/api/person-career'
import { getPersonDisplayName } from '@/shared/lib/person-display-name'
import { parseSignedDateParts } from '@/shared/lib/tenure-person-utils'

import {
  CABINET_PARTY_ROLE_OPTIONS,
  TL_POSITION_BADGE_LINE_HEXES,
  TL_TERRITORY_PALETTE,
} from './cabinets-section.constants'

export function getPersonName(
  person:
    | {
        name?: string | null
        surname?: string | null
        middleName?: string | null
        /** 개인 표시 순서 — 빠뜨리면 국가 기본값도 없는 역사국가 인물이 성-우선으로 떨어진다 */
        nameDisplayOrder?: string | null
        country?: { defaultNameDisplayOrder?: string | null } | null
      }
    | null
    | undefined,
): string {
  if (!person) return '—'
  return getPersonDisplayName(
    {
      name: person.name ?? '',
      surname: person.surname ?? null,
      middleName: person.middleName ?? null,
      nameDisplayOrder: person.nameDisplayOrder ?? null,
      country: person.country ?? null,
    },
    true,
  )
}

/**
 * 군주·국가 원수 재임 표시명 — 등록한 군주명(왕명)이 있으면 그것을, 없으면 인물 표시명.
 */
export function getRegnalOrPersonDisplayName(
  tenure: {
    regnalName?: string | null
    person?: Parameters<typeof getPersonName>[0] | null
  } | null | undefined,
): string {
  if (!tenure) return '—'
  const regnal = tenure.regnalName?.trim()
  if (regnal) return regnal
  if (tenure.person) return getPersonName(tenure.person)
  return '—'
}

/** 인물 출신 한 줄 — API `birthCity` / `birthAdminDivision` / `birthPlaceText` */
export function getPersonBirthPlaceLabel(
  person:
    | {
        birthCity?: { name?: string | null } | null
        birthAdminDivision?: { name?: string | null } | null
        birthPlaceText?: string | null
      }
    | null
    | undefined,
): string | null {
  if (!person) return null
  const city = person.birthCity?.name?.trim()
  if (city) return city
  const div = person.birthAdminDivision?.name?.trim()
  if (div) return div
  const text = person.birthPlaceText?.trim()
  return text || null
}

/**
 * 개각(제2·3차 내각 등) 고유 출범·종료일을 최우선으로 사용하고, 비어 있을 때만 수반 재임 기간으로 폴백한다.
 */
export function resolveCabinetEffectiveDates(
  cabinet:
    | {
        startDate?: string | null
        endDate?: string | null
        headTenure?: {
          startDate?: string | null
          endDate?: string | null
        } | null
      }
    | null
    | undefined,
): { startDate: string | null; endDate: string | null } {
  if (!cabinet) return { startDate: null, endDate: null }
  return {
    startDate: cabinet.startDate ?? cabinet.headTenure?.startDate ?? null,
    endDate: cabinet.endDate ?? cabinet.headTenure?.endDate ?? null,
  }
}

/** 수반 재임 기준 상단 브레드크럼: 「제N대 [M기] 이름」 또는 이름만 / 없으면 행정부 명칭 또는 「행정부 상세」 */
export function formatCabinetHeadBreadcrumbLabel(
  headTenure:
    | {
        person?: Parameters<typeof getPersonName>[0]
        ordinal?: number | null
        subTermNumber?: number | null
      }
    | null
    | undefined,
  cabinetName?: string | null,
): string {
  if (!headTenure) {
    const trimmedCabinetName = cabinetName?.trim()
    return trimmedCabinetName || '행정부 상세'
  }
  const personLabel = headTenure.person ? getPersonName(headTenure.person) : null
  const ordinalNum = headTenure.ordinal
  if (!personLabel || personLabel === '—') {
    const trimmedCabinetName = cabinetName?.trim()
    return trimmedCabinetName || '행정부 상세'
  }
  if (ordinalNum == null) return personLabel
  const subLabel =
    headTenure.subTermNumber != null ? ` ${headTenure.subTermNumber}기` : ''
  return `제${ordinalNum}대${subLabel} ${personLabel}`
}

/** 퇴임일 기준 나이 계산 (birthDate/birthYear 기반, 기원전·서기 모두 지원) */
export function calcAgeAtEndTenure(
  person: {
    birthDate?: string | null
    birthYear?: number | null
    birthEra?: 'BC' | 'AD' | string | null
  } | null,
  tenureEndDate: string | null | undefined,
): number | null {
  if (!person || !tenureEndDate) return null
  const endParts = parseSignedDateParts(tenureEndDate)
  if (!endParts) return null

  const birthParts = parseSignedDateParts(person.birthDate, person.birthEra)
  if (birthParts) {
    let age = endParts.signedYear - birthParts.signedYear
    if (
      endParts.month < birthParts.month ||
      (endParts.month === birthParts.month && endParts.day < birthParts.day)
    )
      age -= 1
    return age >= 0 ? age : null
  }
  if (person.birthYear != null) {
    const signedBirthYear =
      person.birthEra === 'BC' ? -Math.abs(person.birthYear) : person.birthYear
    const age = endParts.signedYear - signedBirthYear
    return age >= 0 ? age : null
  }
  return null
}

/** 재임 기록 목록 — 시간순(이른 날짜 먼저) 정렬 */
export function compareTenureAchievementsChronological(
  a: { startDate?: string | null },
  b: { startDate?: string | null },
): number {
  const ka = a.startDate ? parseIsoChronologyKey(String(a.startDate)) : null
  const kb = b.startDate ? parseIsoChronologyKey(String(b.startDate)) : null
  if (ka != null && kb != null) return ka - kb
  if (ka != null) return -1
  if (kb != null) return 1
  return 0
}

/** 타임라인 연도 뱃지 — 시작일 기준 연도 */
export function tenureAchievementPrimaryYearLabel(
  startDate: string | null | undefined,
): string {
  if (!startDate) return '기간 미정'
  const parts = parseSignedDateParts(startDate)
  if (!parts) return '기간'
  return parts.era === 'BC' ? `BC ${parts.absYear}` : String(parts.absYear)
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—'
  const parts = parseSignedDateParts(value)
  if (!parts) return '—'
  const yPrefix = parts.era === 'BC' ? 'BC ' : ''
  const m = String(parts.month).padStart(2, '0')
  const d = String(parts.day).padStart(2, '0')
  return `${yPrefix}${parts.absYear}.${m}.${d}`
}

/** 다국 행정부 묶음으로 병합되어, 현재 재임 화면에 끌어온 소스 재임의 업적인지 */
export function isLinkagePeerAchievement(
  ach: { tenureId?: string | null },
  contextTenureId: string,
): boolean {
  const t = typeof ach.tenureId === 'string' ? ach.tenureId.trim() : ''
  return t.length > 0 && t !== contextTenureId
}

/** 리치텍스트 HTML의 첫 이미지 src (썸네일용) */
const IMG_SRC_RE = /<img[^>]+src=["']([^"']+)["']/i
export function extractFirstImageSrcFromHtml(html: string): string | null {
  if (!html || typeof html !== 'string') return null
  const m = html.match(IMG_SRC_RE)
  const raw = m?.[1]?.trim()
  return raw || null
}

const TENURE_BODY_IMG_TAG_RE = /<img\b/i

/**
 * 읽기/편집 초기값 공통: 재임 칸·사건 정본 중 무엇을 보여줄지.
 * - 한쪽만 있으면 그쪽
 * - 둘 다 있으면: 한쪽에만 이미지가 있으면 그쪽(요약은 재임·그림은 사건에 둔 경우 대비)
 * - 둘 다 글+그림이면 재임 칸 우선
 */
export function getTenureAchievementDisplayBody(selAch: {
  description?: string | null
  event?: { description?: string | null } | null
}): string {
  const rawLocal = selAch.description ?? ''
  const rawEvent = selAch.event?.description ?? ''
  const hasLocal = rawLocal.trim() !== ''
  const hasEvent = rawEvent.trim() !== ''
  if (!hasEvent) return rawLocal
  if (!hasLocal) return rawEvent
  const localImg = TENURE_BODY_IMG_TAG_RE.test(rawLocal)
  const eventImg = TENURE_BODY_IMG_TAG_RE.test(rawEvent)
  if (eventImg && !localImg) return rawEvent
  return rawLocal
}

/** 리치텍스트 HTML을 평문으로 줄여 카드 요약 등에 사용 */
export function stripHtmlToPlain(html: string, maxLen: number): string {
  const plain = html
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (plain.length <= maxLen) return plain
  return `${plain.slice(0, maxLen)}…`
}

export const APPOINTMENT_METHOD_LABEL: Record<string, string> = {
  DIRECT_ELECTION: '직접 선거',
  INDIRECT_ELECTION: '간접 선거',
  PARLIAMENTARY_ELECTION: '의회 선출',
  APPOINTMENT: '임명',
  HEREDITARY: '세습',
  COUP: '쿠데타 / 혁명',
  OTHER: '기타',
}

export const END_REASON_LABEL: Record<string, string> = {
  TERM_COMPLETED: '임기 만료',
  RESIGNATION: '사임 / 사퇴',
  ABDICATION: '자진 퇴위',
  SUCCESSION_TRANSFER: '양위 / 선위',
  REMOVAL: '폐위 / 해임',
  IMPEACHMENT: '탄핵',
  DEATH_IN_OFFICE: '재임 중 사망',
  OVERTHROWN: '쿠데타 / 혁명으로 축출',
  WAR_DEFEAT: '전쟁 패배',
  STATE_DISSOLVED: '국가 멸망',
  OTHER: '기타',
}

/** 두 날짜 사이 재임기간을 "N년 M개월 D일" 형태로 반환 (기원전·서기 모두 지원) */
export function calcTenureDuration(
  startDate: string | null | undefined,
  endDate: string | null | undefined,
): string | null {
  if (!startDate) return null
  const start = parseSignedDateParts(startDate)
  const end = endDate
    ? parseSignedDateParts(endDate)
    : parseSignedDateParts(new Date())
  if (!start || !end) return null

  let years = end.signedYear - start.signedYear
  let months = end.month - start.month
  let days = end.day - start.day

  if (days < 0) {
    months -= 1
    const approxYear = end.era === 'AD' && end.absYear >= 100 ? end.absYear : 2001
    const prevMonth = new Date(Date.UTC(approxYear, end.month - 1, 0))
    days += prevMonth.getUTCDate()
  }
  if (months < 0) {
    years -= 1
    months += 12
  }
  if (years < 0) return null

  const parts: string[] = []
  if (years > 0) parts.push(`${years}년`)
  if (months > 0) parts.push(`${months}개월`)
  if (days > 0 || parts.length === 0) parts.push(`${days}일`)
  return parts.join(' ')
}

export function labelCabinetPartyRole(role: string): string {
  return (
    CABINET_PARTY_ROLE_OPTIONS.find((option) => option.value === role)?.label ??
    role
  )
}

export type CabinetTerritoryPalette = (typeof TL_TERRITORY_PALETTE)[number]

type HeadForTerritoryKey = {
  historicalCountryId?: string | null
  countryId?: string | null
  historicalCountry?: { id?: string | null; name?: string | null } | null
  country?: { id?: string | null; name?: string | null } | null
}

/** 목록·필터에서 소속 구분 키 (위젯에서 ordinal 맵과 함께 사용) */
export function territoryKeyFromHead(
  head: HeadForTerritoryKey | null | undefined,
): string {
  if (!head) return 'default'
  const raw = head as Record<string, unknown>
  const hid =
    head.historicalCountryId ??
    (typeof raw.historical_country_id === 'string'
      ? raw.historical_country_id
      : null) ??
    head.historicalCountry?.id ??
    null
  const cid =
    head.countryId ??
    (typeof raw.country_id === 'string' ? raw.country_id : null) ??
    head.country?.id ??
    null
  // 같은 현대 국가 내에서는 모든 행정부가 동일 색이어야 함 → 현대 국가 우선.
  if (cid) return `c:${cid}`
  if (hid) return `h:${hid}`
  const name =
    head.historicalCountry?.name?.trim() || head.country?.name?.trim() || null
  if (name) return `n:${name}`
  return 'default'
}

/** FNV-1a 32bit — ordinal 맵 없을 때만 사용 */
function hashStringFnv1a(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/**
 * 행정부 1건 기준 키 — 수반 재임 소속만 본다.
 * 같은 국가의 행정부는 이름이 달라도 같은 색이다.
 */
export function territoryKeyFromCabinet(
  cabinet:
    | {
        id?: string
        name?: string | null
        countryId?: string | null
        historicalCountryId?: string | null
        country?: { id?: string | null; name?: string | null } | null
        historicalCountry?: { id?: string | null; name?: string | null } | null
        headTenure?: HeadForTerritoryKey | null
      }
    | null
    | undefined,
): string {
  if (cabinet?.headTenure) {
    return territoryKeyFromHead(cabinet.headTenure)
  }
  if (cabinet) {
    return territoryKeyFromHead({
      countryId: cabinet.countryId,
      historicalCountryId: cabinet.historicalCountryId,
      country: cabinet.country,
      historicalCountry: cabinet.historicalCountry,
    })
  }
  return 'default'
}

/**
 * 타임라인 카드 강조색 — `ordinalByTerritoryKey`는 `buildCabinetTerritoryOrdinalMap(filteredCabinets)` 사용.
 */

/**
 * 타임라인 직책 뱃지 선색 — 직위 정의 id가 있으면 그걸로, 없으면 표시 직함 문자열로 해시해 팔레트에서 고름.
 * 같은 직위(같은 id 또는 같은 직함 문자열)는 항상 같은 색.
 */
export function lineColorForCabinetHeadPositionBadge(
  input: {
    positionDefinitionId?: string | null
    tenureTitle?: string | null
    definitionTitle?: string | null
  },
  defaultLineHex: string,
): string {
  const n = TL_POSITION_BADGE_LINE_HEXES.length
  if (n === 0) return defaultLineHex

  const defId =
    typeof input.positionDefinitionId === 'string'
      ? input.positionDefinitionId.trim()
      : ''
  if (defId) {
    return TL_POSITION_BADGE_LINE_HEXES[
      hashStringFnv1a(`pd:${defId}`) % n
    ] as string
  }

  const title =
    (typeof input.definitionTitle === 'string'
      ? input.definitionTitle.trim()
      : '') ||
    (typeof input.tenureTitle === 'string' ? input.tenureTitle.trim() : '')
  if (!title) return defaultLineHex

  return TL_POSITION_BADGE_LINE_HEXES[
    hashStringFnv1a(`title:${title}`) % n
  ] as string
}

export function paletteForCabinetListItem(
  cabinet:
    | {
        name?: string | null
        headTenure?: HeadForTerritoryKey | null
      }
    | null
    | undefined,
  ordinalByTerritoryKey?: Map<string, number> | null,
): CabinetTerritoryPalette {
  const key = territoryKeyFromCabinet(cabinet)
  if (ordinalByTerritoryKey && ordinalByTerritoryKey.size > 0) {
    const ord = ordinalByTerritoryKey.get(key) ?? 0
    return TL_TERRITORY_PALETTE[ord % TL_TERRITORY_PALETTE.length]
  }
  const h = hashStringFnv1a(key)
  return TL_TERRITORY_PALETTE[h % TL_TERRITORY_PALETTE.length]
}

/** `filteredCabinets` 기준으로 소속(+행정부명) 키 → 0..n-1 (정렬된 키 순) */
export function buildCabinetTerritoryOrdinalMap(
  cabinets: {
    id?: string
    name?: string | null
    headTenure?: HeadForTerritoryKey | null
  }[],
): Map<string, number> {
  const keys = new Set<string>()
  for (const c of cabinets) {
    keys.add(territoryKeyFromCabinet(c))
  }
  const sorted = [...keys].sort()
  const m = new Map<string, number>()
  sorted.forEach((k, i) => m.set(k, i))
  return m
}

/** 카드에 표시할 소속 국가명 — API가 country/historicalCountry를 내려줄 때 사용 */
export function getHeadTenureTerritoryLabel(
  head:
    | {
        historicalCountry?: { name?: string | null } | null
        country?: { name?: string | null } | null
      }
    | null
    | undefined,
  fallbackModernCountryName: string,
): string {
  if (!head) return fallbackModernCountryName
  if (head.historicalCountry?.name) return head.historicalCountry.name
  if (head.country?.name) return head.country.name
  return fallbackModernCountryName
}

/** 타임라인 범례·툴팁용 — 소속 + 행정부 명칭이 있으면 구분 */
export function getCabinetTerritoryLegendLabel(
  cabinet:
    | {
        name?: string | null
        headTenure?: HeadForTerritoryKey | null
      }
    | null
    | undefined,
  fallbackModernCountryName: string,
): string {
  const base = getHeadTenureTerritoryLabel(
    cabinet?.headTenure,
    fallbackModernCountryName,
  )
  const cn = cabinet?.name?.trim()
  if (cn) return `${base} · ${cn}`
  return base
}

export type CabinetTerritoryLegendEntry = {
  key: string
  label: string
  line: string
}

/** 범례 정렬 — 시작일이 빠른(오래된) 국가가 먼저. 현대국가(페이지)는 보통 맨 뒤 */
export type CabinetTerritoryLegendSortContext = {
  modernCountryId?: string
  historicalCountries?: Array<{
    id: string
    startYear?: number | null
    startEra?: string | null
    startMonth?: number | null
    startDay?: number | null
  }>
  /** 역사국가 단독 상세 페이지 */
  pageHistoricalCountry?: {
    id: string
    startYear?: number | null
    startEra?: string | null
    startMonth?: number | null
    startDay?: number | null
  }
}

const SORT_KEY_MODERN_PAGE = 9_000_000_000
const SORT_KEY_UNKNOWN = 9_000_000_001
const SORT_KEY_NAME_ONLY = 9_000_000_002

/** BC/AD·연월일 → 숫자 한 줄(오름차순 = 시간 순) */
function historicalEntityStartSortKey(p: {
  startYear?: number | null
  startEra?: string | null
  startMonth?: number | null
  startDay?: number | null
}): number {
  if (p.startYear == null) return SORT_KEY_UNKNOWN
  const y = p.startEra === 'BC' ? -p.startYear : p.startYear
  const mo = (p.startMonth ?? 1) - 1
  const da = (p.startDay ?? 1) - 1
  return y * 10_000 + mo * 100 + da
}

function parseTerritoryKeyForSort(key: string): {
  kind: 'h' | 'c' | 'n' | 'default'
  id?: string
} {
  if (key === 'default') return { kind: 'default' }
  const base = key.split('|name:')[0] ?? key
  if (base.startsWith('h:')) return { kind: 'h', id: base.slice(2) }
  if (base.startsWith('c:')) return { kind: 'c', id: base.slice(2) }
  if (base.startsWith('n:')) return { kind: 'n' }
  return { kind: 'default' }
}

function sortKeyForTerritoryLegendEntry(
  key: string,
  ctx: CabinetTerritoryLegendSortContext | undefined,
): number {
  const parsed = parseTerritoryKeyForSort(key)
  if (parsed.kind === 'h' && parsed.id) {
    const fromList = ctx?.historicalCountries?.find((h) => h.id === parsed.id)
    const fromPage =
      ctx?.pageHistoricalCountry?.id === parsed.id
        ? ctx.pageHistoricalCountry
        : undefined
    const meta = fromList ?? fromPage
    if (meta) return historicalEntityStartSortKey(meta)
    return SORT_KEY_UNKNOWN
  }
  if (parsed.kind === 'c' && parsed.id) {
    if (ctx?.modernCountryId && parsed.id === ctx.modernCountryId) {
      return SORT_KEY_MODERN_PAGE
    }
    return SORT_KEY_UNKNOWN
  }
  if (parsed.kind === 'n') return SORT_KEY_NAME_ONLY
  return SORT_KEY_UNKNOWN
}

/** 현재 필터된 목록 기준 소속별 범례(색 점 + 라벨) — 국가 시작일 오름차순, 동일 시 라벨 */
export function buildCabinetTerritoryLegendEntries(
  cabinets: {
    name?: string | null
    headTenure?: HeadForTerritoryKey | null
  }[],
  fallbackModernCountryName: string,
  ordinalByTerritoryKey: Map<string, number>,
  sortContext?: CabinetTerritoryLegendSortContext,
  options?: { groupByHeadTerritory?: boolean },
): CabinetTerritoryLegendEntry[] {
  if (options?.groupByHeadTerritory) {
    const firstByBase = new Map<
      string,
      { name?: string | null; headTenure?: HeadForTerritoryKey | null }
    >()
    for (const c of cabinets) {
      const b = territoryKeyFromHead(c.headTenure)
      if (!firstByBase.has(b)) firstByBase.set(b, c)
    }
    const bases = [...firstByBase.keys()].sort((a, bb) => {
      const ka = sortKeyForTerritoryLegendEntry(a, sortContext)
      const kb = sortKeyForTerritoryLegendEntry(bb, sortContext)
      if (ka !== kb) return ka - kb
      return a.localeCompare(bb, 'ko')
    })
    const out: CabinetTerritoryLegendEntry[] = []
    bases.forEach((base, ord) => {
      const cab = firstByBase.get(base)!
      const line = TL_TERRITORY_PALETTE[ord % TL_TERRITORY_PALETTE.length].line
      const label = getHeadTenureTerritoryLabel(
        cab.headTenure,
        fallbackModernCountryName,
      )
      out.push({ key: base, label, line })
    })
    return out
  }

  const seen = new Map<
    string,
    { name?: string | null; headTenure?: HeadForTerritoryKey | null }
  >()
  for (const c of cabinets) {
    const k = territoryKeyFromCabinet(c)
    if (!seen.has(k)) seen.set(k, c)
  }
  const out: CabinetTerritoryLegendEntry[] = []
  for (const [key, cab] of seen) {
    const ord = ordinalByTerritoryKey.get(key) ?? 0
    const line = TL_TERRITORY_PALETTE[ord % TL_TERRITORY_PALETTE.length].line
    const label = getCabinetTerritoryLegendLabel(cab, fallbackModernCountryName)
    out.push({ key, label, line })
  }
  out.sort((a, b) => {
    const ka = sortKeyForTerritoryLegendEntry(a.key, sortContext)
    const kb = sortKeyForTerritoryLegendEntry(b.key, sortContext)
    if (ka !== kb) return ka - kb
    return a.label.localeCompare(b.label, 'ko')
  })
  return out
}

/** 연도 버블 본문색 — 라이트는 팔레트 대비색, 다크는 테마 본문색으로 가독성 유지 */
export function getTimelineBubbleTextColors(
  itemP: { line: string; textColor: string },
  isDark: boolean,
  themeText: string,
): { year: string; term: string } {
  if (!isDark) {
    return { year: itemP.textColor, term: itemP.line }
  }
  return { year: themeText, term: itemP.line }
}

/** 직함 판별용 — 정의·재임·영문·현지어·비고 앞부분을 한 덩어리로 */
export function headTenureTitleBundle(
  head: GovernmentHeadTenureInCabinetList | null | undefined,
): string {
  if (!head) return ''
  const def = head.positionDefinition
  const parts = [
    def?.title,
    def?.titleEn,
    def?.titleLocal,
    head.title,
    head.titleEn,
    head.notes?.slice(0, 400),
  ].filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
  try {
    return parts.join(' ').normalize('NFKC')
  } catch {
    return parts.join(' ')
  }
}

/**
 * 군주 직함 판별용 — `notes`는 제외.
 * 비고에 「천황 재위 중」「당시 황제」 등 서술이 있으면 총리 재임이 군주로 오인된다.
 */
function headTenureTitleBundleForSovereignCheck(
  head: GovernmentHeadTenureInCabinetList | null | undefined,
): string {
  if (!head) return ''
  const def = head.positionDefinition
  const parts = [
    def?.title,
    def?.titleEn,
    def?.titleLocal,
    head.title,
    head.titleEn,
  ].filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
  try {
    return parts.join(' ').normalize('NFKC')
  } catch {
    return parts.join(' ')
  }
}

/**
 * 직함 번들에 군주·황제 계열 표기가 있으면 참 (`notes` 제외).
 * 총리 직함이면 제외. (구버전은 천황·황제·술탄·차르만 봐서 유럽 국왕·King 등이 행정부 타임라인 군주 띠에서 빠졌음)
 */
function tenureBundleHasSovereignMonarchTitle(
  head: GovernmentHeadTenureInCabinetList | null | undefined,
): boolean {
  if (!head) return false
  const tb = headTenureTitleBundleForSovereignCheck(head)
  if (/내각총리|內閣總理|内閣総理|首相|총리대신|Prime\s+Minister/i.test(tb)) {
    return false
  }
  return (
    /천황|황제|皇帝|술탄|Sultan|차르|Tsar|국왕|国王|大公|대공|Archduke|Grand\s+Duke/i.test(
      tb,
    ) ||
    /\b(?:King|Queen|Kaiser|Kaiserin|König|Königin|Emperor|Empress|Tsarina|Shah|Shahbanu)\b/i.test(
      tb,
    ) ||
    /(?:^|[\s·\-/])(?:Re|Rey|Roi|Reine)\b/i.test(tb)
  )
}

/**
 * 행정부 타임라인에서만 숨길 때 쓰는 좁은 직함 판별.
 * 총리가 실질 수반인 체제에서 원수 내각 행이 겹치는 경우(천황·황제·술탄·차르 등)만 숨긴다.
 * 국왕·King·Kaiser 등 유럽식 군주 직접 통치 내각은 그리드에 남긴다.
 */
function tenureBundleHasCeremonialHeadCabinetHideTitle(
  head: GovernmentHeadTenureInCabinetList | null | undefined,
): boolean {
  if (!head) return false
  const tb = headTenureTitleBundleForSovereignCheck(head)
  if (
    /친정|親政|내각총리|內閣總理|内閣総理|首相|총리대신|Prime\s+Minister/i.test(tb)
  ) {
    return false
  }
  return /천황|황제|皇帝|天皇|술탄|Sultan|차르|Tsar|Tsarina/i.test(tb)
}

export interface CabinetVisibilityContext {
  name?: string | null
  description?: string | null
  linkageGroupId?: string | null
  _count?: {
    members?: number | null
    memberTenures?: number | null
  } | null
}

/**
 * 내각(행정부) 타임라인에서 숨길 수반인지 — `HEAD_OF_STATE`(또는 타입 없음)이면서
 * 의례적 원수(천황·황제·술탄·차르 등)로만 자동 생성된 빈 내각만 숨긴다.
 * 사용자가 명시적으로 내각 명칭·설명·각료·다국 연계·친정 직함을 지정한 경우는 표시한다.
 */
export function shouldHideCabinetFromExecutiveTimeline(
  head: GovernmentHeadTenureInCabinetList | null | undefined,
  cabinet?: CabinetVisibilityContext | null,
): boolean {
  if (cabinet) {
    if (
      cabinet.name?.trim() ||
      cabinet.description?.trim() ||
      cabinet.linkageGroupId
    ) {
      return false
    }
    const memberCount =
      (cabinet._count?.members ?? 0) + (cabinet._count?.memberTenures ?? 0)
    if (memberCount > 0) {
      return false
    }
  }
  if (!head) return false
  const pt = head.positionType ?? head.positionDefinition?.positionType ?? null

  if (pt != null && pt !== '' && pt !== 'HEAD_OF_STATE') {
    return false
  }

  return tenureBundleHasCeremonialHeadCabinetHideTitle(head)
}

/** 비군주 재임 줄만 — 재위(군주직, isMonarchical) 행은 제외 */
function isLegacyTenureMonarchForCabinetTimeline(
  head: GovernmentHeadTenureInCabinetList | null | undefined,
): boolean {
  if (!head) return false
  if ((head as { isMonarchical?: boolean }).isMonarchical === true)
    return false
  const pt = head.positionType ?? head.positionDefinition?.positionType ?? null
  if (pt === 'HEAD_OF_GOVERNMENT') return false
  return tenureBundleHasSovereignMonarchTitle(head)
}

function tenureRowPersonId(
  t: GovernmentHeadTenureInCabinetList,
): string | null {
  const row = t as { personId?: string | null; person?: { id?: string | null } }
  if (row.personId && typeof row.personId === 'string') return row.personId
  if (row.person?.id) return row.person.id
  return null
}

/**
 * 타임라인 군주 색·연호·기간 겹침 — 군주 테이블 병합 행 또는 직함 번들 판별.
 */
export function isSovereignMonarchTenureForCabinetTimeline(
  head: GovernmentHeadTenureInCabinetList | null | undefined,
): boolean {
  if (!head) return false
  if ((head as { isMonarchical?: boolean }).isMonarchical === true)
    return true
  return isLegacyTenureMonarchForCabinetTimeline(head)
}

function toSignedChronologyKey(
  era: 'BC' | 'AD' | string | null | undefined,
  year: number,
  month: number,
  day: number,
): number {
  const signedYear = era === 'BC' ? -Math.abs(year) : Math.abs(year)
  return signedYear * 10000 + month * 100 + day
}

function parseIsoChronologyKey(isoDate: string): number | null {
  const trimmed = isoDate.trim()
  const match = /^([+-]?\d{1,6})(?:-(\d{1,2}))?(?:-(\d{1,2}))?/.exec(trimmed)
  if (match) {
    const rawYear = Number(match[1])
    const month = match[2] ? Number(match[2]) : 1
    const day = match[3] ? Number(match[3]) : 1
    if (Number.isFinite(rawYear) && rawYear !== 0) {
      return rawYear * 10000 + month * 100 + day
    }
  }
  const d = new Date(trimmed)
  if (Number.isNaN(d.getTime())) return null
  return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate()
}

function eraChronologyBounds(era: RegnalEraDto): { start: number; end: number } {
  const startEra = era.startEra ?? 'AD'
  const sm = era.startMonth ?? 1
  const sd = era.startDay ?? 1
  const startKey = toSignedChronologyKey(startEra, era.startYear, sm, sd)
  if (era.endYear == null) {
    return { start: startKey, end: 99991231 }
  }
  const endEra = era.endEra ?? startEra
  const em = era.endMonth ?? 12
  const ed = era.endDay ?? 31
  const endKey = toSignedChronologyKey(endEra, era.endYear, em, ed)
  return { start: startKey, end: endKey }
}

export function pickRegnalEraForDate(
  eras: RegnalEraDto[] | null | undefined,
  isoDate: string,
): RegnalEraDto | null {
  if (!eras?.length || !isoDate) return null
  const targetKey = parseIsoChronologyKey(isoDate)
  if (targetKey == null) return null
  const sorted = [...eras].sort(
    (a, b) => eraChronologyBounds(a).start - eraChronologyBounds(b).start,
  )
  for (const era of sorted) {
    const { start, end } = eraChronologyBounds(era)
    if (targetKey >= start && targetKey <= end) return era
  }
  return null
}

/** 연호명을 「○○ 시대」 형태로 (이미 「…시대」로 끝나면 그대로) */
export function formatReignEraLineLabel(
  era: RegnalEraDto | null,
): string | null {
  if (!era?.eraName?.trim()) return null
  const n = era.eraName.trim()
  if (/시대\s*$/.test(n)) return n
  return `${n} 시대`
}

function cabinetHeadSameTerritoryAsTenure(
  head: {
    historicalCountryId?: string | null
    countryId?: string | null
  },
  tenure: {
    historicalCountryId?: string | null
    countryId?: string | null
  },
): boolean {
  const hHist = head.historicalCountryId
  if (hHist != null && hHist !== '') {
    return tenure.historicalCountryId === hHist
  }
  return (
    tenure.countryId === head.countryId &&
    (tenure.historicalCountryId == null || tenure.historicalCountryId === '')
  )
}

function toMonotonicDays(raw: string | Date): number | null {
  const parts = parseSignedDateParts(raw)
  if (!parts) return null
  return parts.signedYear * 372 + (parts.month - 1) * 31 + parts.day
}

function headTenureDateRangeMs(tenure: {
  startDate?: string | null
  endDate?: string | null
}): { start: number; end: number } | null {
  if (!tenure.startDate) return null
  const start = toMonotonicDays(tenure.startDate)
  if (start == null) return null
  const nowDays = toMonotonicDays(new Date()) ?? 2026 * 372
  const end = tenure.endDate ? (toMonotonicDays(tenure.endDate) ?? nowDays) : nowDays
  return { start, end: Math.max(start, end) }
}

function tenureRangesOverlap(
  a: GovernmentHeadTenureInCabinetList,
  b: GovernmentHeadTenureInCabinetList,
): boolean {
  const ra = headTenureDateRangeMs(a)
  const rb = headTenureDateRangeMs(b)
  if (!ra || !rb) return false
  return ra.start <= rb.end && rb.start <= ra.end
}

/**
 * 타임라인·범례·겹침 계산용 군주 후보 목록.
 * - 재위(군주직, isMonarchical) 행은 항상 포함.
 * - 같은 사람·기간이 군주 테이블에 있으면, 겹치는 재임(legacy) 군주 줄은 제외(이중 표시 방지).
 */
export function effectiveMonarchTenuresForCabinetTimeline(
  allCountryTenures:
    | readonly GovernmentHeadTenureInCabinetList[]
    | null
    | undefined,
): GovernmentHeadTenureInCabinetList[] {
  if (!allCountryTenures?.length) return []
  const list = [...allCountryTenures]
  const sovereignRows = list.filter(
    (t) => (t as { isMonarchical?: boolean }).isMonarchical === true,
  )
  const legacyCandidates = list.filter((t) =>
    isLegacyTenureMonarchForCabinetTimeline(t),
  )
  const keptLegacy: GovernmentHeadTenureInCabinetList[] = []
  for (const t of legacyCandidates) {
    const pid = tenureRowPersonId(t)
    let shadowed = false
    if (pid) {
      for (const s of sovereignRows) {
        if (tenureRowPersonId(s) !== pid) continue
        if (tenureRangesOverlap(t, s)) {
          shadowed = true
          break
        }
      }
    }
    if (!shadowed) keptLegacy.push(t)
  }
  return [...sovereignRows, ...keptLegacy]
}

/**
 * 국가 상세 「행정부」타임라인의 국가 범위.
 * 현대국가 페이지: `countryId`만 있는 총리 재임과 `historicalCountryId`만 있는 천황 재임을 한 묶음으로 본다.
 */
export type CabinetTimelineCountryScope =
  | {
      kind: 'modern'
      modernCountryId: string
      linkedHistoricalCountryIds: readonly string[]
    }
  | {
      kind: 'historical'
      historicalCountryId: string
      constituentHistoricalCountryIds?: readonly string[]
    }

export function tenureInCabinetTimelineCountryScope(
  tenureItem: {
    countryId?: string | null
    historicalCountryId?: string | null
  },
  scope: CabinetTimelineCountryScope,
): boolean {
  if (scope.kind === 'historical') {
    if (
      tenureItem.historicalCountryId == null ||
      tenureItem.historicalCountryId === ''
    ) {
      return false
    }
    if (tenureItem.historicalCountryId === scope.historicalCountryId) {
      return true
    }
    return Boolean(
      scope.constituentHistoricalCountryIds?.includes(
        tenureItem.historicalCountryId,
      ),
    )
  }
  const linked = new Set(scope.linkedHistoricalCountryIds)
  if (
    tenureItem.historicalCountryId != null &&
    tenureItem.historicalCountryId !== ''
  ) {
    return linked.has(tenureItem.historicalCountryId)
  }
  return (
    tenureItem.countryId === scope.modernCountryId &&
    (tenureItem.historicalCountryId == null ||
      tenureItem.historicalCountryId === '')
  )
}

function headTenuresMatchForMonarchOverlap(
  monarch: GovernmentHeadTenureInCabinetList,
  execHead: GovernmentHeadTenureInCabinetList,
  scope: CabinetTimelineCountryScope | null | undefined,
): boolean {
  if (scope) {
    return (
      tenureInCabinetTimelineCountryScope(monarch, scope) &&
      tenureInCabinetTimelineCountryScope(execHead, scope)
    )
  }
  return cabinetHeadSameTerritoryAsTenure(monarch, execHead)
}

/**
 * 행정부 수반(내각용·군주 아님) 재임 기간이, 같은 영토에 등록된 군주 재임 기간과 겹치는지.
 * 타임라인에서 「해당 군주 재위 중의 행정부」만 가로 강조할 때 사용.
 * `scope`가 있으면 현대국가+연결 역사국가를 한 범위로 매칭한다.
 */
export function executiveHeadOverlapsMonarchReignInCountry(
  execHead: GovernmentHeadTenureInCabinetList | null | undefined,
  allCountryTenures:
    | readonly GovernmentHeadTenureInCabinetList[]
    | null
    | undefined,
  scope?: CabinetTimelineCountryScope | null,
): boolean {
  if (!execHead?.startDate || !allCountryTenures?.length) return false
  if (shouldHideCabinetFromExecutiveTimeline(execHead)) return false

  const execRange = headTenureDateRangeMs(execHead)
  if (!execRange) return false

  const monarchPool = effectiveMonarchTenuresForCabinetTimeline(
    allCountryTenures,
  )
  for (const m of monarchPool) {
    if (!isSovereignMonarchTenureForCabinetTimeline(m)) continue
    if (!headTenuresMatchForMonarchOverlap(m, execHead, scope)) continue
    const mRange = headTenureDateRangeMs(m)
    if (!mRange) continue
    if (execRange.start <= mRange.end && mRange.start <= execRange.end)
      return true
  }
  return false
}

/** `#rgb` / `#rrggbb` → 0–255 */
function parseHexRgb(hex: string): { r: number; g: number; b: number } {
  const h = hex.replace('#', '').trim()
  if (h.length === 3) {
    return {
      r: parseInt(h[0] + h[0], 16),
      g: parseInt(h[1] + h[1], 16),
      b: parseInt(h[2] + h[2], 16),
    }
  }
  if (h.length >= 6) {
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
    }
  }
  return { r: 99, g: 102, b: 241 }
}

/** 타임라인 가로 띠 — 스파인 위 얇은 하이라이트(연속된 동일 군주 구간은 끊기지 않고 이어짐) */
export function cabinetTimelineMonarchRailGradient(
  lineHex: string,
  isDark: boolean,
  opts?: { connectPrev?: boolean; connectNext?: boolean },
): string {
  const [red, green, blue] = Object.values(parseHexRgb(lineHex))
  const edgeAlpha = isDark ? 0.18 : 0.12
  const midAlpha = isDark ? 0.52 : 0.4
  const startAlpha = opts?.connectPrev ? midAlpha : 0
  const nearStartAlpha = opts?.connectPrev ? midAlpha : edgeAlpha
  const nearEndAlpha = opts?.connectNext ? midAlpha : edgeAlpha
  const endAlpha = opts?.connectNext ? midAlpha : 0
  return `linear-gradient(90deg, rgba(${red},${green},${blue},${startAlpha}) 0%, rgba(${red},${green},${blue},${nearStartAlpha}) 12%, rgba(${red},${green},${blue},${midAlpha}) 50%, rgba(${red},${green},${blue},${nearEndAlpha}) 88%, rgba(${red},${green},${blue},${endAlpha}) 100%)`
}

/** 군주 범례·연호 칩 테두리/배경 */
export function cabinetTimelineMonarchUiTint(
  lineHex: string,
  isDark: boolean,
): { border: string; background: string } {
  const { r, g, b } = parseHexRgb(lineHex)
  return {
    border: `rgba(${r},${g},${b},${isDark ? 0.32 : 0.22})`,
    background: `rgba(${r},${g},${b},${isDark ? 0.12 : 0.07})`,
  }
}

/** 연호·직함만 — 인물 이름은 행정부 카드/축에 넣지 않음 */
function monarchCaptionFromTenure(
  monarch: GovernmentHeadTenureInCabinetList,
  execStartIso: string,
): string {
  const era = pickRegnalEraForDate(monarch.regnalEras, execStartIso)
  const eraLine = formatReignEraLineLabel(era)
  if (eraLine) return eraLine
  const t =
    monarch.positionDefinition?.title?.trim() || monarch.title?.trim() || '군주'
  return t
}

/** 타임라인 군주 범례 — 등록 왕명(군주명) 우선, 다음 인물명, 없으면 연호 */
export function sovereignLegendPersonLabelFromMonarchTenure(
  m: GovernmentHeadTenureInCabinetList | null | undefined,
  pivotIso: string | null | undefined,
): string {
  if (!m) return '—'
  const regnal = m.regnalName?.trim()
  if (regnal) return regnal
  const nm = getPersonName(m.person)
  if (nm && nm !== '—') return nm
  const iso = (pivotIso ?? m.startDate ?? '').trim()
  if (!iso) return '—'
  const era = pickRegnalEraForDate(m.regnalEras, iso)
  return formatReignEraLineLabel(era) ?? '—'
}

/**
 * 내각(수반 재임 또는 개각·합의체 자체 기간)과 날짜로 겹치는 군주 재임 한 건(겹침 길이 최대).
 */
export function overlappingMonarchTenureForExecutiveHead(
  execHead: GovernmentHeadTenureInCabinetList | null | undefined,
  allCountryTenures:
    | readonly GovernmentHeadTenureInCabinetList[]
    | null
    | undefined,
  scope?: CabinetTimelineCountryScope | null,
  cabinetOverride?: {
    startDate?: string | null
    endDate?: string | null
    countryId?: string | null
    historicalCountryId?: string | null
  } | null,
): GovernmentHeadTenureInCabinetList | null {
  if (!allCountryTenures?.length) return null
  if (execHead && shouldHideCabinetFromExecutiveTimeline(execHead)) return null

  const effectiveStartDate =
    cabinetOverride?.startDate?.trim() || execHead?.startDate || null
  const effectiveEndDate =
    cabinetOverride?.startDate?.trim()
      ? (cabinetOverride.endDate ?? null)
      : (execHead?.endDate ?? null)
  if (!effectiveStartDate) return null

  const syntheticSubject: GovernmentHeadTenureInCabinetList = execHead
    ? {
        ...execHead,
        startDate: effectiveStartDate,
        endDate: effectiveEndDate,
        countryId: cabinetOverride?.countryId ?? execHead.countryId ?? null,
        historicalCountryId:
          cabinetOverride?.historicalCountryId ??
          execHead.historicalCountryId ??
          null,
      }
    : ({
        id: '__collective__',
        startDate: effectiveStartDate,
        endDate: effectiveEndDate,
        countryId: cabinetOverride?.countryId ?? null,
        historicalCountryId: cabinetOverride?.historicalCountryId ?? null,
      } as GovernmentHeadTenureInCabinetList)

  const execRange = headTenureDateRangeMs(syntheticSubject)
  if (!execRange) return null

  const monarchPool = effectiveMonarchTenuresForCabinetTimeline(
    allCountryTenures,
  )
  let best: GovernmentHeadTenureInCabinetList | null = null
  let bestSamePolity = false
  let bestOverlap = -1
  for (const monarchItem of monarchPool) {
    if (!isSovereignMonarchTenureForCabinetTimeline(monarchItem)) continue
    if (!headTenuresMatchForMonarchOverlap(monarchItem, syntheticSubject, scope))
      continue
    const monarchRange = headTenureDateRangeMs(monarchItem)
    if (!monarchRange) continue
    if (
      execRange.start <= monarchRange.end &&
      monarchRange.start <= execRange.end
    ) {
      const overlapMs =
        Math.min(execRange.end, monarchRange.end) -
        Math.max(execRange.start, monarchRange.start)
      const samePolity = cabinetHeadSameTerritoryAsTenure(
        monarchItem,
        syntheticSubject,
      )
      if (
        (samePolity && !bestSamePolity) ||
        (samePolity === bestSamePolity && overlapMs > bestOverlap)
      ) {
        bestSamePolity = samePolity
        bestOverlap = overlapMs
        best = monarchItem
      }
    }
  }
  return best
}

/**
 * 내각 수반 재임과 날짜로 겹치는 군주 — 타임라인 축·범례용 짧은 캡션(연호·직함, 인물명 없음).
 */
export function overlappingMonarchCaptionForExecutiveHead(
  execHead: GovernmentHeadTenureInCabinetList | null | undefined,
  allCountryTenures:
    | readonly GovernmentHeadTenureInCabinetList[]
    | null
    | undefined,
  scope?: CabinetTimelineCountryScope | null,
  cabinetOverride?: {
    startDate?: string | null
    endDate?: string | null
    countryId?: string | null
    historicalCountryId?: string | null
  } | null,
): string | null {
  const pivotStart =
    cabinetOverride?.startDate?.trim() || execHead?.startDate || null
  if (!pivotStart) return null
  const mon = overlappingMonarchTenureForExecutiveHead(
    execHead,
    allCountryTenures,
    scope,
    cabinetOverride,
  )
  if (!mon) return null
  return monarchCaptionFromTenure(mon, pivotStart)
}

function unionExecutiveHeadRangesMs(
  timelineCabinets: readonly ({
    headTenure: GovernmentHeadTenureInCabinetList | null
    startDate?: string | null
    endDate?: string | null
  } & CabinetVisibilityContext)[],
): { start: number; end: number } | null {
  let minStart = Infinity
  let maxEnd = -Infinity
  for (const cabinetItem of timelineCabinets) {
    const headItem = cabinetItem.headTenure
    if (headItem && shouldHideCabinetFromExecutiveTimeline(headItem, cabinetItem)) continue
    const effectiveDates = resolveCabinetEffectiveDates(cabinetItem)
    const rangeResult = effectiveDates.startDate
      ? headTenureDateRangeMs(effectiveDates)
      : null
    if (!rangeResult) continue
    if (rangeResult.start < minStart) minStart = rangeResult.start
    if (rangeResult.end > maxEnd) maxEnd = rangeResult.end
  }
  if (minStart === Infinity) return null
  return { start: minStart, end: maxEnd }
}

export type MonarchReignLegendItem = {
  id: string
  label: string
  startYear: number
  endYear: number
}

/** 타임라인에 올라온 행정부 기간과 겹치는 군주 재위 — 헤더 표기용 */
export function monarchReignLegendForCabinetTimeline(
  timelineCabinets: readonly ({
    headTenure: GovernmentHeadTenureInCabinetList | null
    startDate?: string | null
    endDate?: string | null
  } & CabinetVisibilityContext)[],
  allCountryTenures:
    | readonly GovernmentHeadTenureInCabinetList[]
    | null
    | undefined,
  scope: CabinetTimelineCountryScope,
): MonarchReignLegendItem[] {
  if (!allCountryTenures?.length || !timelineCabinets.length) return []

  const union = unionExecutiveHeadRangesMs(timelineCabinets)
  if (!union) return []

  const nowYear = new Date().getFullYear()
  const out: MonarchReignLegendItem[] = []
  const seen = new Set<string>()

  const monarchPool = effectiveMonarchTenuresForCabinetTimeline(
    allCountryTenures,
  )
  for (const monarchItem of monarchPool) {
    if (!isSovereignMonarchTenureForCabinetTimeline(monarchItem) || !monarchItem.startDate) continue
    if (!tenureInCabinetTimelineCountryScope(monarchItem, scope)) continue
    const monarchRange = headTenureDateRangeMs(monarchItem)
    if (!monarchRange) continue
    if (monarchRange.end < union.start || monarchRange.start > union.end) continue
    if (seen.has(monarchItem.id)) continue
    seen.add(monarchItem.id)
    const cap = monarchCaptionFromTenure(monarchItem, monarchItem.startDate)
    const startParts = parseSignedDateParts(monarchItem.startDate)
    if (!startParts) continue
    const endParts = monarchItem.endDate ? parseSignedDateParts(monarchItem.endDate) : null
    const signedStartYear = startParts.signedYear
    const signedEndYear = endParts ? endParts.signedYear : nowYear
    const startYearLabel = startParts.era === 'BC' ? `BC ${startParts.absYear}` : String(startParts.absYear)
    const endYearLabel = endParts
      ? endParts.era === 'BC'
        ? `BC ${endParts.absYear}`
        : String(endParts.absYear)
      : String(nowYear)
    out.push({
      id: monarchItem.id,
      label: `${cap} ${startYearLabel}–${endYearLabel}`,
      startYear: signedStartYear,
      endYear: signedEndYear,
    })
  }
  out.sort((left, right) => left.startYear - right.startYear)
  return out
}

/** 타임라인 헤더 연도 — 행정부 수반 재임 시작·끝 + (겹치는) 군주 재위 시작·끝 포함 */
export function cabinetTimelineHeaderYearRange(
  timelineCabinets: readonly ({
    headTenure: GovernmentHeadTenureInCabinetList | null
    startDate?: string | null
    endDate?: string | null
  } & CabinetVisibilityContext)[],
  allCountryTenures?:
    | readonly GovernmentHeadTenureInCabinetList[]
    | null
    | undefined,
  scope?: CabinetTimelineCountryScope | null,
): { minY: number | null; maxY: number | null } {
  const years: number[] = []
  const nowYear = new Date().getFullYear()

  for (const cabinetItem of timelineCabinets) {
    const effectiveDates = resolveCabinetEffectiveDates(cabinetItem)
    const effStart = effectiveDates.startDate
    const effEnd = effectiveDates.endDate
    if (!effStart) continue
    const startYear = parseSignedDateParts(effStart)?.signedYear
    if (startYear != null) years.push(startYear)
    const endYear = effEnd ? parseSignedDateParts(effEnd)?.signedYear : nowYear
    if (endYear != null) years.push(endYear)
  }

  if (allCountryTenures?.length) {
    const monarchPool = effectiveMonarchTenuresForCabinetTimeline(
      allCountryTenures,
    )
    for (const cabinetItem of timelineCabinets) {
      const headItem = cabinetItem.headTenure
      if (
        !headItem?.startDate ||
        shouldHideCabinetFromExecutiveTimeline(headItem, cabinetItem)
      ) {
        continue
      }
      const effectiveDates = resolveCabinetEffectiveDates(cabinetItem)
      const execRange = headTenureDateRangeMs(effectiveDates)
      if (!execRange) continue
      for (const monarchItem of monarchPool) {
        if (!isSovereignMonarchTenureForCabinetTimeline(monarchItem)) continue
        if (!headTenuresMatchForMonarchOverlap(monarchItem, headItem, scope)) continue
        const monarchRange = headTenureDateRangeMs(monarchItem)
        if (!monarchRange) continue
        if (execRange.start <= monarchRange.end && monarchRange.start <= execRange.end) {
          const monarchStartYear = monarchItem.startDate
            ? parseSignedDateParts(monarchItem.startDate)?.signedYear
            : null
          if (monarchStartYear != null) years.push(monarchStartYear)
          const monarchEndYear = monarchItem.endDate
            ? parseSignedDateParts(monarchItem.endDate)?.signedYear
            : nowYear
          if (monarchEndYear != null) years.push(monarchEndYear)
        }
      }
    }
  }

  if (years.length === 0) return { minY: null, maxY: null }
  return { minY: Math.min(...years), maxY: Math.max(...years) }
}

function tenureCoversIsoDate(
  tenure: { startDate?: string | null; endDate?: string | null },
  isoDate: string,
): boolean {
  if (!tenure.startDate || !isoDate) return false
  const t = parseIsoChronologyKey(isoDate)
  const start = parseIsoChronologyKey(tenure.startDate)
  if (t == null || start == null) return false
  const end = tenure.endDate
    ? (parseIsoChronologyKey(tenure.endDate) ?? 99991231)
    : 99991231
  return t >= start && t <= end
}

/**
 * 수반 취임일이 속한 재위 연호·시대 한 줄.
 * 수반 재임에 `regnalEras`가 있으면 우선하고, 없으면 같은 소속의 국가원수 재임 연호를 찾는다.
 */
export function resolveReignEraLineForCabinetHead(
  head: GovernmentHeadTenureInCabinetList | null | undefined,
  countryTenures:
    | readonly GovernmentHeadTenureInCabinetList[]
    | null
    | undefined,
  scope?: CabinetTimelineCountryScope | null,
  cabinetStartDateOverride?: string | null,
  cabinetTerritoryOverride?: {
    countryId?: string | null
    historicalCountryId?: string | null
  } | null,
): string | null {
  const pivotStartIso = cabinetStartDateOverride ?? head?.startDate ?? null
  if (!pivotStartIso) return null
  const iso = pivotStartIso
  /** 총리 등에 잘못 붙은 연호만으로 메이지 시대 등이 나오지 않게 — 군주 재임만 자기 연호 사용 */
  if (head) {
    const own = pickRegnalEraForDate(head.regnalEras, iso)
    if (own && isSovereignMonarchTenureForCabinetTimeline(head)) {
      return formatReignEraLineLabel(own)
    }
  }

  if (!countryTenures?.length) return null
  const territorySubject: GovernmentHeadTenureInCabinetList = head
    ? {
        ...head,
        countryId: cabinetTerritoryOverride?.countryId ?? head.countryId ?? null,
        historicalCountryId:
          cabinetTerritoryOverride?.historicalCountryId ??
          head.historicalCountryId ??
          null,
      }
    : ({
        id: '__collective__',
        countryId: cabinetTerritoryOverride?.countryId ?? null,
        historicalCountryId:
          cabinetTerritoryOverride?.historicalCountryId ?? null,
      } as GovernmentHeadTenureInCabinetList)
  if (!territorySubject.countryId && !territorySubject.historicalCountryId) {
    return null
  }
  const monarchPool = effectiveMonarchTenuresForCabinetTimeline(countryTenures)
  const monarchs = monarchPool.filter((t) => {
    if (!tenureCoversIsoDate(t, iso)) return false
    if (!isSovereignMonarchTenureForCabinetTimeline(t)) return false
    if (scope) {
      return headTenuresMatchForMonarchOverlap(t, territorySubject, scope)
    }
    return cabinetHeadSameTerritoryAsTenure(territorySubject, t)
  })
  for (const m of monarchs) {
    const era = pickRegnalEraForDate(m.regnalEras, iso)
    if (era) return formatReignEraLineLabel(era)
  }
  return null
}

/* ─────────────────────────── 목록 표지(정치체 전환 · 군주 교체 · 기록 공백) ─────────────────────────── */

/**
 * 행정부 목록(연표·원장) 행 사이에 끼우는 표지.
 * - polity: 소속 정치체가 바뀌는 자리(일본 제국 → 일본국). 예전엔 19행 모두에 칩을 붙여 반복은 시끄럽고
 *   정작 '바뀌는 순간'은 안 보였다 — 바뀔 때만 머리 한 번.
 * - reign: 겹치는 군주가 바뀌는 자리(메이지 → 쇼와). 예전엔 축 색으로만 말했는데 군주 색 팔레트가 서로
 *   거의 같은 주황이라 구분이 안 됐고 범례도 접혀 있었다 — 글자로.
 * - gap: 같은 정치체·같은 직함인데 대수가 건너뛰거나(제10대 → 제43대) 대수 없이 10년 이상 비는 자리.
 *   예전엔 축이 끊김 없이 이어져 1901–1945 공백이 연속으로 읽혔다.
 */
export type CabinetListMarker =
  | {
      kind: 'polity'
      key: string
      label: string
      /** 같은 자리에서 군주도 바뀌면 한 줄로 합친다('일본 제국 · 군주 메이지') — 머리 3단 쌓임 방지 */
      reignLabel?: string | null
    }
  | { kind: 'reign'; key: string; label: string }
  | { kind: 'gap'; key: string; label: string; detail: string | null }
  /** 분할 통치 — 왕국이 분국으로 나뉜 시기의 머리(511–558 · 분국 4곳). `cabinet-partition-markers` */
  | { kind: 'partition'; key: string; label: string; detail: string | null }

export interface CabinetListMarkerInput {
  id: string
  /** null이면 정치체 표지를 만들지 않는다(필터로 한 정치체만 볼 때 등) */
  polityKey: string | null
  polityLabel: string | null
  /** 군주 표지 키 — 같은 군주가 정치체만 바뀌어 이어지면(사르데냐 왕 → 이탈리아 왕) 다시 달지 않도록 이름을 쓴다 */
  reignKey: string | null
  reignLabel: string | null
  /**
   * 대수 비교 계열 — 직함 글자가 아니라 축(정부수반 · 국가원수)으로 묶는다.
   * 이탈리아는 같은 자리가 '총리'·'정부수반'으로 갈려 있어 글자로 비교하면 1861→1917 공백을 놓쳤다.
   */
  positionKey: string
  ordinal: number | null
  /** 재집권 회차(기) — 2기 이상은 첫 임기의 대수를 다시 쓰므로(졸리티 제13대 5기) 대수 흐름에서 뺀다 */
  subTermNumber: number | null
  startSignedYear: number | null
  endSignedYear: number | null
  /**
   * 같은 해 안 순서까지 가르는 시작 정렬 키(부호 연·월·일, 예: 1898·01·12 → 18980112).
   * 연도만으로 줄 세우면 1898년 세 내각(제7·8·9대)이 화면 순서(내림차순이면 거꾸로)를 따라가 '제7~8대 미등록'이 잡혔다.
   */
  startSortKey?: number | null
}

/** 대수 없이도 공백으로 볼 최소 햇수 */
const CABINET_GAP_MIN_YEARS = 10

function formatSignedYearLabel(signedYear: number): string {
  return signedYear < 0 ? `BC ${Math.abs(signedYear)}` : String(signedYear)
}

function formatGapYearSpan(fromYear: number | null, toYear: number | null): string | null {
  if (fromYear == null || toYear == null || toYear <= fromYear) return null
  return `${formatSignedYearLabel(fromYear)}–${formatSignedYearLabel(toYear)} · ${toYear - fromYear}년`
}

/**
 * 행 id → 그 행 앞에 그릴 표지(그리는 순서: 공백 → 정치체 → 군주). rows는 **화면 순서**(오름·내림 어느 쪽이든).
 *
 * 공백은 시간순으로 훑어 찾는다:
 * - 대수 공백: 같은 정치체·같은 축에서 '새 대수'(1기·회차 없음)만 이어 보며, 직전 새 대수보다 2 이상 뛰면 그 사이.
 *   재집권(2기+)은 옛 대수를 다시 쓰므로 건너뛴다 — 안 그러면 제24대 뒤 제13대 5기가 '제14~23대 미등록'으로 잡혔다.
 * - 햇수 공백: 시간순으로 이웃한 두 행 중 하나라도 대수가 없고 같은 정치체에서 10년 이상 비면.
 * 표지는 그 쌍 가운데 화면에서 나중에 오는 행 앞에 단다(오름차순이면 새 행, 내림차순이면 옛 행).
 */
export function buildCabinetListMarkers(
  rows: readonly CabinetListMarkerInput[],
): Map<string, CabinetListMarker[]> {
  const gapMarkerByIndex = new Map<number, CabinetListMarker>()
  const chronoIndexes = rows
    .map((_row, displayIndex) => displayIndex)
    .filter((displayIndex) => rows[displayIndex].startSignedYear != null)
    .sort((leftIndex, rightIndex) => {
      const leftRow = rows[leftIndex]
      const rightRow = rows[rightIndex]
      const leftKey = leftRow.startSortKey ?? (leftRow.startSignedYear as number) * 10000
      const rightKey = rightRow.startSortKey ?? (rightRow.startSignedYear as number) * 10000
      if (leftKey !== rightKey) return leftKey - rightKey
      /* 날짜까지 같으면 대수 → 마지막으로 화면 순서 */
      if (leftRow.ordinal != null && rightRow.ordinal != null && leftRow.ordinal !== rightRow.ordinal) {
        return leftRow.ordinal - rightRow.ordinal
      }
      return leftIndex - rightIndex
    })

  const placeGap = (olderIndex: number, newerIndex: number, marker: CabinetListMarker) => {
    const laterDisplayIndex = Math.max(olderIndex, newerIndex)
    if (!gapMarkerByIndex.has(laterDisplayIndex)) {
      gapMarkerByIndex.set(laterDisplayIndex, { ...marker, key: `gap-${rows[laterDisplayIndex].id}` })
    }
  }

  const ordinalAnchorBySeries = new Map<string, number>()
  chronoIndexes.forEach((displayIndex, chronoPos) => {
    const row = rows[displayIndex]
    const seriesKey = `${row.polityKey ?? ''}|${row.positionKey}`
    const isFreshOrdinal =
      row.ordinal != null && (row.subTermNumber == null || row.subTermNumber <= 1)

    if (isFreshOrdinal) {
      const anchorIndex = ordinalAnchorBySeries.get(seriesKey)
      const anchorRow = anchorIndex != null ? rows[anchorIndex] : null
      if (anchorRow?.ordinal != null && row.ordinal != null) {
        const missingCount = row.ordinal - anchorRow.ordinal - 1
        if (missingCount >= 1) {
          const firstMissing = anchorRow.ordinal + 1
          const lastMissing = row.ordinal - 1
          placeGap(anchorIndex as number, displayIndex, {
            kind: 'gap',
            key: '',
            label:
              missingCount === 1
                ? `제${firstMissing}대 미등록`
                : `제${firstMissing}~${lastMissing}대 미등록 (${missingCount}대)`,
            detail: formatGapYearSpan(anchorRow.endSignedYear, row.startSignedYear),
          })
        }
      }
      if (anchorRow?.ordinal == null || (row.ordinal as number) > anchorRow.ordinal) {
        ordinalAnchorBySeries.set(seriesKey, displayIndex)
      }
    }

    const prevChronoIndex = chronoPos > 0 ? chronoIndexes[chronoPos - 1] : null
    if (prevChronoIndex == null) return
    const prevRow = rows[prevChronoIndex]
    if (prevRow.polityKey !== row.polityKey) return
    if (prevRow.ordinal != null && row.ordinal != null) return
    if (
      prevRow.endSignedYear != null &&
      row.startSignedYear != null &&
      row.startSignedYear - prevRow.endSignedYear >= CABINET_GAP_MIN_YEARS
    ) {
      placeGap(prevChronoIndex, displayIndex, {
        kind: 'gap',
        key: '',
        label: `${formatSignedYearLabel(prevRow.endSignedYear)}–${formatSignedYearLabel(row.startSignedYear)} 기록 없음`,
        detail: `${row.startSignedYear - prevRow.endSignedYear}년`,
      })
    }
  })

  const polityKeys = new Set(
    rows.map((row) => row.polityKey).filter((key): key is string => Boolean(key)),
  )
  const reignKeys = new Set(
    rows.map((row) => row.reignKey).filter((key): key is string => Boolean(key)),
  )
  const showPolity = polityKeys.size >= 2
  const showReign = reignKeys.size >= 2

  const markerMap = new Map<string, CabinetListMarker[]>()
  rows.forEach((row, rowIndex) => {
    const markers: CabinetListMarker[] = []
    const prevRow = rowIndex > 0 ? rows[rowIndex - 1] : null
    const gapMarker = gapMarkerByIndex.get(rowIndex)
    if (gapMarker) markers.push(gapMarker)
    const reignChanged = Boolean(
      showReign &&
        row.reignKey &&
        row.reignLabel &&
        (!prevRow || prevRow.reignKey !== row.reignKey),
    )
    if (
      showPolity &&
      row.polityKey &&
      row.polityLabel &&
      (!prevRow || prevRow.polityKey !== row.polityKey)
    ) {
      markers.push({
        kind: 'polity',
        key: `polity-${row.id}`,
        label: row.polityLabel,
        ...(reignChanged ? { reignLabel: row.reignLabel } : {}),
      })
    } else if (reignChanged && row.reignLabel) {
      markers.push({ kind: 'reign', key: `reign-${row.id}`, label: row.reignLabel })
    }
    if (markers.length > 0) markerMap.set(row.id, markers)
  })

  return markerMap
}

/** 취임 방식 → 퇴임 사유 한 줄('의회 선출 → 사임 / 사퇴'). 둘 다 없으면 null */
export function formatCabinetTransitionLine(
  head: { appointmentMethod?: string | null; endReason?: string | null } | null | undefined,
  labels: {
    appointment: Readonly<Record<string, string>>
    endReason: Readonly<Record<string, string>>
  },
): { appointment: string | null; endReason: string | null } | null {
  if (!head) return null
  const appointment = head.appointmentMethod
    ? (labels.appointment[head.appointmentMethod] ?? null)
    : null
  const endReason = head.endReason ? (labels.endReason[head.endReason] ?? null) : null
  if (!appointment && !endReason) return null
  return { appointment, endReason }
}
