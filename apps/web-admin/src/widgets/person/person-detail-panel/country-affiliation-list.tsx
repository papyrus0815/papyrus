/**
 * 개요 '국가 소속·국적' — 나라마다 알약 하나: 동그란 국기 + 이름, 그 아래 '국적 1922–1932 · 망명 1929–1940'.
 * 예전엔 소속 한 줄마다 알약이 따로 서서 같은 나라가 국적·복무·망명으로 세 번 나왔고, 국기가 없었으며,
 * '1922년 1월 1일 ~ 1925년 12월 31일'처럼 긴 날짜가 알약을 늘렸다. 정확한 기간은 마우스를 올리면(title) 보인다.
 */
import { useState } from 'react'

import { LuLandmark } from 'react-icons/lu'
import styled, { css } from 'styled-components'

import { formatDateKo, formatIsoDateKo, formatPeriod } from './helpers'
import type { PersonDetailData } from './types'

import { getUploadImageUrl } from '@/shared/api/upload'

type Affiliation = NonNullable<PersonDetailData['countryAffiliations']>[number]

export type AffiliationCountryTarget = {
  id: string
  name?: string
  kind: 'historical' | 'modern'
}

const TYPE_LABELS: Record<string, string> = {
  CITIZENSHIP: '국적',
  BIRTH_PLACE: '출생',
  DEATH_PLACE: '사망',
  RESIDENCE: '거주',
  PRIMARY_RESIDENCE: '거주',
  SERVED: '복무',
  EXILE: '망명',
  OTHER: '기타',
}

/**
 * 소속 국가의 국기.
 * - 역사 국가: 그 나라 자체 이미지가 있을 때만. 이어지는 현대 국가의 국기는 빌리지 않는다 —
 *   소련처럼 후계국이 여럿이면 첫 연결(예: 투르크메니스탄) 국기가 붙어 틀린 국기가 된다.
 * - 현대 국가: 업로드 이미지 → ISO 코드(flagcdn) → 국기 이모지.
 * 둘 다 없으면 null — 중립 아이콘을 그린다.
 */
export function affiliationFlag(aff: Affiliation): { src: string | null; emoji: string | null } {
  if (aff.historicalCountry) {
    const upload = aff.historicalCountry.thumbnailUrl
    return { src: upload ? getUploadImageUrl(upload) || upload : null, emoji: null }
  }
  const country = aff.country
  if (!country) return { src: null, emoji: null }
  const src = country.thumbnailUrl
    ? getUploadImageUrl(country.thumbnailUrl) || country.thumbnailUrl
    : country.isoCode
      ? `https://flagcdn.com/w80/${country.isoCode.toLowerCase()}.png`
      : null
  return { src, emoji: country.flagEmoji ?? null }
}

function yearLabel(year: number | null | undefined, era: string | null | undefined, iso?: string | null) {
  const resolved = year ?? (iso ? Number.parseInt(iso.slice(0, 4), 10) : Number.NaN)
  if (resolved == null || Number.isNaN(resolved)) return null
  return era === 'BC' ? `기원전 ${resolved}` : String(resolved)
}

/** 알약에 쓰는 짧은 기간 — 연도만('1922–1932', 출생·사망은 '1879') */
export function affiliationYears(aff: Affiliation, isDeceased: boolean): string | null {
  const start = yearLabel(aff.startYear, aff.startEra, aff.startDate)
  const end = yearLabel(aff.endYear, aff.endEra, aff.endDate)
  const isPointEvent =
    aff.affiliationType === 'BIRTH_PLACE' || aff.affiliationType === 'DEATH_PLACE'
  if (isPointEvent && !end) return start
  if (!start && !end) return null
  if (start && end) return start === end ? start : `${start}–${end}`
  if (start) return `${start}–${isDeceased ? '' : '현재'}`
  return `~${end}`
}

function affiliationPeriod(aff: Affiliation, isDeceased: boolean): string | null {
  const start =
    aff.startYear != null
      ? formatDateKo(aff.startYear, aff.startMonth, aff.startDay, aff.startEra)
      : formatIsoDateKo(aff.startDate)
  const end =
    aff.endYear != null
      ? formatDateKo(aff.endYear, aff.endMonth, aff.endDay, aff.endEra)
      : formatIsoDateKo(aff.endDate)
  const isPointEvent =
    aff.affiliationType === 'BIRTH_PLACE' || aff.affiliationType === 'DEATH_PLACE'
  if (isPointEvent && !end) return start || null
  return formatPeriod(start, end, isDeceased ? '미상' : '현재') || null
}

function FlagDot({ aff }: { aff: Affiliation }) {
  const { src, emoji } = affiliationFlag(aff)
  const [broken, setBroken] = useState(false)
  return (
    <Dot aria-hidden="true">
      {src && !broken ? (
        <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} />
      ) : emoji ? (
        <span>{emoji}</span>
      ) : (
        <LuLandmark size={14} />
      )}
    </Dot>
  )
}

function countryKey(aff: Affiliation, index: number): string {
  const country = aff.historicalCountry ?? aff.country ?? null
  return country?.id
    ? `${aff.historicalCountry ? 'h' : 'm'}:${country.id}`
    : `name:${country?.name ?? `unknown-${index}`}`
}

function startSortKey(aff: Affiliation): number {
  const year = aff.startYear ?? (aff.startDate ? Number.parseInt(aff.startDate.slice(0, 4), 10) : Number.NaN)
  if (year == null || Number.isNaN(year)) return Number.POSITIVE_INFINITY
  return aff.startEra === 'BC' ? -year : year
}

/**
 * 같은 나라는 알약 하나로 — 우선순위가 가장 높은 소속의 자리에 모은다.
 * 알약 안 순서는 국적이 먼저, 나머지는 시작 연도순.
 */
export function groupAffiliationsByCountry(
  sorted: Affiliation[],
): Array<{ key: string; head: Affiliation; items: Affiliation[] }> {
  const groups: Array<{ key: string; head: Affiliation; items: Affiliation[] }> = []
  const byKey = new Map<string, (typeof groups)[number]>()
  sorted.forEach((aff, index) => {
    const key = countryKey(aff, index)
    const existing = byKey.get(key)
    if (existing) existing.items.push(aff)
    else {
      const group = { key, head: aff, items: [aff] }
      byKey.set(key, group)
      groups.push(group)
    }
  })
  for (const group of groups) {
    group.items.sort((left, right) => {
      const leftCitizen = left.affiliationType === 'CITIZENSHIP' ? 0 : 1
      const rightCitizen = right.affiliationType === 'CITIZENSHIP' ? 0 : 1
      if (leftCitizen !== rightCitizen) return leftCitizen - rightCitizen
      return startSortKey(left) - startSortKey(right)
    })
  }
  return groups
}

/** 제목 옆 개수 — 소속 줄 수가 아니라 나라 수 */
export function countAffiliationCountries(affiliations: Affiliation[]): number {
  return new Set(affiliations.map((aff, index) => countryKey(aff, index))).size
}

export function CountryAffiliationList({
  affiliations,
  isDeceased,
  onOpenCountry,
  plain = false,
}: {
  affiliations: Affiliation[]
  isDeceased: boolean
  onOpenCountry: (target: AffiliationCountryTarget) => void
  /** 정보 칸용 — 알약 바탕 없이 한 줄에 한 나라 */
  plain?: boolean
}) {
  const sorted = affiliations
    .slice()
    .sort((left, right) => (left.priority ?? 999) - (right.priority ?? 999))

  const groups = groupAffiliationsByCountry(sorted)

  return (
    <List $plain={plain}>
      {groups.map((group) => {
        const country = group.head.historicalCountry ?? group.head.country ?? null
        const parts = group.items.map((aff) => {
          const typeLabel = aff.affiliationType
            ? (TYPE_LABELS[aff.affiliationType] ?? aff.affiliationType)
            : '소속'
          return {
            short: [typeLabel, affiliationYears(aff, isDeceased)].filter(Boolean).join(' '),
            full: [typeLabel, affiliationPeriod(aff, isDeceased)].filter(Boolean).join(' '),
          }
        })
        const name = country?.name ?? '국가 미상'
        const tooltip = [name, ...parts.map((part) => part.full)].join('\n')
        const body = (
          <>
            <FlagDot aff={group.head} />
            <Text>
              <Name>{name}</Name>
              <Meta>{parts.map((part) => part.short).join(' · ')}</Meta>
            </Text>
          </>
        )
        return (
          <li key={group.key}>
            {country?.id ? (
              <Chip
                as="button"
                type="button"
                title={tooltip}
                onClick={() =>
                  onOpenCountry({
                    id: country.id,
                    name: country.name,
                    kind: group.head.historicalCountry ? 'historical' : 'modern',
                  })
                }
              >
                {body}
              </Chip>
            ) : (
              <Chip title={tooltip}>{body}</Chip>
            )}
          </li>
        )
      })}
    </List>
  )
}

const Chip = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 10px;
  max-width: 100%;
  padding: 6px 16px 6px 6px;
  border: none;
  border-radius: 22px;
  background: ${({ theme }) => theme.colors.background.secondary};
  font: inherit;
  text-align: left;
  color: inherit;
  transition:
    transform 0.12s ease,
    background 0.12s ease;

  &:is(button) {
    cursor: pointer;
    &:hover {
      transform: translateY(-1px);
      background: ${({ theme }) =>
        theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.07)'};
    }
    &:focus-visible {
      outline: 2px solid ${({ theme }) => theme.colors.text.primary};
      outline-offset: 2px;
    }
  }
`

const List = styled.ul<{ $plain: boolean }>`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;

  ${({ $plain }) =>
    $plain &&
    css`
      flex-direction: column;
      gap: 10px;
      ${Chip} {
        padding: 0;
        border-radius: 8px;
        background: none;
      }
      ${Chip}:is(button):hover {
        transform: none;
        background: none;
        text-decoration: underline;
        text-underline-offset: 3px;
      }
    `}
`

/** 동그란 국기 — 직사각형 국기를 가운데로 잘라 동전처럼 */
const Dot = styled.span`
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  overflow: hidden;
  border-radius: 50%;
  background: ${({ theme }) => theme.colors.background.primary};
  box-shadow: inset 0 0 0 1px
    ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.08)')};
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 18px;
  line-height: 1;
  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
`

const Text = styled.span`
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
`

const Name = styled.span`
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13.5px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.primary};
`

const Meta = styled.span`
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  word-break: keep-all;
  color: ${({ theme }) => theme.colors.text.tertiary};
`
