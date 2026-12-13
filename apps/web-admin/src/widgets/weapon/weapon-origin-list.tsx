/**
 * 병기 역방향 목록 — 국가 상세(군사 탭) '개발·운용 병기', 기업 상세 '생산 병기'.
 *
 * 병기 상세에선 운용국·제조사로 갈 수 있었지만 거꾸로 국가·기업에서 병기로 오는 길이 없었다.
 * 등록된 게 없으면 아무것도 그리지 않는다 — 빈 머리 하나가 매 국가 페이지에 서면 소음이다.
 * 평평한 머리줄 + 가는 선 표(카드 안에 카드를 두지 않는다).
 */
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import styled from 'styled-components'

import { DIGIT_DISPLAY, ledgerHairline, ledgerHairlineStrong } from '@/entities/event/ui/ledger-tokens'
import {
  WEAPON_KIND_LABELS,
  WEAPON_KIND_SLUGS,
  type WeaponListFilter,
  type WeaponListItem,
  formatServicePeriod,
  weaponApi,
  weaponCategoryLabel,
  weaponQueryKeys,
} from '@/shared/api/weapon'
import { pathKeys } from '@/shared/router'

const VISIBLE_LIMIT = 12

export interface WeaponOriginListProps {
  title: string
  filter: WeaponListFilter
  /** 총람으로 넘어갈 때 쓸 국가 이름(총람의 국가 거르기는 이름 기준). 없으면 총람 링크만 */
  catalogCountryName?: string | null
  /** 행에 운용국도 보일지 — 기업 페이지(여러 나라에 납품)면 true */
  showCountry?: boolean
  className?: string
}

/** 도입 연도순(미상은 뒤), 같으면 이름순 */
export function sortWeaponsByEra(items: readonly WeaponListItem[]): WeaponListItem[] {
  return [...items].sort(
    (left, right) =>
      (left.introducedYear ?? Number.MAX_SAFE_INTEGER) -
        (right.introducedYear ?? Number.MAX_SAFE_INTEGER) ||
      left.name.localeCompare(right.name, 'ko'),
  )
}

export function WeaponOriginList({
  title,
  filter,
  catalogCountryName,
  showCountry = false,
  className,
}: WeaponOriginListProps) {
  const hasFilter = Boolean(
    filter.countryId || filter.historicalCountryId || filter.manufacturerCompanyId,
  )
  const weaponsQuery = useQuery({
    queryKey: weaponQueryKeys.filtered(filter),
    queryFn: () => weaponApi.list(filter),
    enabled: hasFilter,
    staleTime: 60_000,
  })

  const items = sortWeaponsByEra(weaponsQuery.data ?? [])
  if (!hasFilter || items.length === 0) return null

  const visible = items.slice(0, VISIBLE_LIMIT)
  const catalogHref = catalogCountryName
    ? `${pathKeys.weapons.list()}?sort=era&country=${encodeURIComponent(catalogCountryName)}`
    : pathKeys.weapons.list()

  return (
    <Root className={className} aria-label={title}>
      <Head>
        <h3>
          {title}
          <Count>{items.length}</Count>
        </h3>
        <CatalogLink to={catalogHref}>
          {items.length > VISIBLE_LIMIT ? `전체 ${items.length}종 보기` : '병기 총람'}
        </CatalogLink>
      </Head>
      <Table>
        <tbody>
          {visible.map((item) => {
            const categoryLabel = weaponCategoryLabel(item.kind, item.category)
            return (
              <tr key={`${item.kind}-${item.id}`}>
                <td className="name">
                  <Link to={pathKeys.weapons.detail(WEAPON_KIND_SLUGS[item.kind], item.id)}>
                    {item.name}
                  </Link>
                </td>
                <td className="sub">
                  {[WEAPON_KIND_LABELS[item.kind], categoryLabel].filter(Boolean).join(' · ')}
                </td>
                {showCountry ? <td className="sub">{item.countryName ?? ''}</td> : null}
                <td className="num">{formatServicePeriod(item)}</td>
              </tr>
            )
          })}
        </tbody>
      </Table>
    </Root>
  )
}

const Root = styled.section`
  display: flex;
  flex-direction: column;
  min-width: 0;
  margin-top: 24px;
`

const Head = styled.div`
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 8px;
  border-bottom: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};

  h3 {
    margin: 0;
    font-size: 13px;
    font-weight: 700;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const Count = styled.span`
  margin-left: 6px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  ${DIGIT_DISPLAY}
`

const CatalogLink = styled(Link)`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
  text-decoration: none;

  &:hover {
    text-decoration: underline;
    text-underline-offset: 2px;
  }
`

const Table = styled.table`
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;

  td {
    padding: 8px 12px 8px 0;
    border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
    vertical-align: baseline;
  }

  td.name a {
    font-weight: 600;
    color: ${({ theme }) => theme.colors.text.primary};
    text-decoration: none;
  }
  td.name a:hover {
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  td.sub {
    font-size: 12px;
    color: ${({ theme }) => theme.colors.text.tertiary};
    white-space: nowrap;
  }

  td.num {
    ${DIGIT_DISPLAY}
    padding-right: 0;
    font-size: 12px;
    text-align: right;
    color: ${({ theme }) => theme.colors.text.secondary};
    white-space: nowrap;
  }
`
