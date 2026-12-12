/**
 * 역사국가 행정부처 탭 — **이 땅을 다스린 외부 통치 기구**.
 *
 * 조선총독부는 일본 정부가 세운 기관이라 소속(역사 축)이 일본 제국이다. 그래서 조선·대한제국 화면의
 * 행정부처에는 나오지 않아 '조선총독부는 어디서 보나'를 찾을 수 없었다. 소속은 그대로 두고, 같은 땅
 * (이 정체가 이어지는 현대 국가)에 붙은 다른 나라의 총독부·점령청을 따로 한 묶음으로 보여 준다.
 * 시기 관계(같은 시기·이후·이전)를 함께 적는다 — 조선 멸망 뒤의 총독부를 조선 기관처럼 읽지 않게.
 */
import { useQuery } from '@tanstack/react-query'
import { FiArrowUpRight, FiGlobe } from 'react-icons/fi'
import { useNavigate } from 'react-router-dom'
import styled from 'styled-components'

import { useHistoricalCountry } from '@/features/historical-country/use-historical-countries.hook'
import {
  type AdministrationDepartment,
  administrationDepartmentApi,
} from '@/shared/api/administration-department'
import { extractSignedYearFromDeptDate } from '@/shared/lib/ministry-department/ministry-department-utils'
import { pathKeys } from '@/shared/router'

type ForeignRuleDepartmentsBarProps = {
  historicalCountryId: string
  polityName?: string
}

type ForeignRuleRow = {
  department: AdministrationDepartment
  startYear: number | null
  endYear: number | null
  relation: string
}

function formatYear(year: number | null): string {
  if (year == null) return '?'
  return year < 0 ? `BC ${Math.abs(year)}` : String(year)
}

export function ForeignRuleDepartmentsBar({
  historicalCountryId,
  polityName,
}: ForeignRuleDepartmentsBarProps) {
  const navigate = useNavigate()
  const { data: polity } = useHistoricalCountry(historicalCountryId)
  const modernCountryIds = polity?.parentModernCountryIds ?? []

  const { data: rows = [] } = useQuery({
    queryKey: [
      'foreign-rule-departments',
      historicalCountryId,
      [...modernCountryIds].sort().join(','),
    ],
    enabled: modernCountryIds.length > 0,
    staleTime: 60_000,
    queryFn: async (): Promise<ForeignRuleRow[]> => {
      const lists = await Promise.all(
        modernCountryIds.map((countryId) =>
          administrationDepartmentApi.getAll({
            countryId,
            kind: 'COLONIAL_GOVERNMENT',
            take: 200,
          }),
        ),
      )
      const seen = new Set<string>()
      const merged = lists.flat().filter((dept) => {
        if (seen.has(dept.id)) return false
        seen.add(dept.id)
        // 이 정체 자신의 기관은 행정부처 목록에 이미 있다
        return dept.historicalCountryId !== historicalCountryId
      })
      const mergedIds = new Set(merged.map((dept) => dept.id))
      const polityStart = polity?.startYear
        ? polity.startEra === 'BC'
          ? -polity.startYear
          : polity.startYear
        : null
      const polityEnd = polity?.endYear
        ? polity.endEra === 'BC'
          ? -polity.endYear
          : polity.endYear
        : null
      return merged
        // 산하 기관은 윗기관 화면에서 — 여기서는 최상위만
        .filter((dept) => !dept.parentId || !mergedIds.has(dept.parentId))
        .map((department) => {
          const startYear = extractSignedYearFromDeptDate(
            department.established,
            department.establishedDate,
          )
          const endYear = extractSignedYearFromDeptDate(
            department.abolished,
            department.abolishedDate,
          )
          const name = polityName ?? polity?.name ?? '이 나라'
          let relation = '같은 땅'
          if (polityEnd != null && startYear != null && startYear >= polityEnd) {
            relation = `${name} 이후`
          } else if (polityStart != null && endYear != null && endYear <= polityStart) {
            relation = `${name} 이전`
          } else if (startYear != null || endYear != null) {
            relation = '같은 시기'
          }
          return { department, startYear, endYear, relation }
        })
        .sort(
          (left, right) =>
            (left.startYear ?? Number.MAX_SAFE_INTEGER) -
            (right.startYear ?? Number.MAX_SAFE_INTEGER),
        )
    },
  })

  if (rows.length === 0) return null

  return (
    <ForeignRuleSection aria-label="이 땅을 다스린 외부 통치 기구">
      <ForeignRuleHeader>
        <FiGlobe size={13} aria-hidden="true" />
        <ForeignRuleTitle>이 땅을 다스린 외부 통치 기구</ForeignRuleTitle>
        <ForeignRuleHint>
          다른 나라 소속이라 이 나라 기관 목록에는 들지 않습니다 · 눌러서 기관 화면으로
        </ForeignRuleHint>
      </ForeignRuleHeader>
      <ForeignRuleList>
        {rows.map(({ department, startYear, endYear, relation }) => (
          <li key={department.id}>
            <ForeignRuleItem
              type="button"
              onClick={() =>
                navigate(pathKeys.government.departmentDetail(department.id))
              }
            >
              <ForeignRuleName>{department.name}</ForeignRuleName>
              <ForeignRuleMeta>
                {formatYear(startYear)}–{endYear != null ? formatYear(endYear) : ''}
              </ForeignRuleMeta>
              {department.historicalCountry?.name ? (
                <ForeignRuleMeta>{department.historicalCountry.name} 소속</ForeignRuleMeta>
              ) : null}
              <ForeignRuleRelation>{relation}</ForeignRuleRelation>
              <FiArrowUpRight size={12} aria-hidden="true" />
            </ForeignRuleItem>
          </li>
        ))}
      </ForeignRuleList>
    </ForeignRuleSection>
  )
}

const ForeignRuleSection = styled.section`
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
`

const ForeignRuleHeader = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 8px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const ForeignRuleTitle = styled.h4`
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const ForeignRuleHint = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
  word-break: keep-all;
`

const ForeignRuleList = styled.ul`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
`

const ForeignRuleItem = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: transparent;
  font: inherit;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.primary};
  cursor: pointer;
  transition:
    border-color 0.14s ease,
    background-color 0.14s ease;

  &:hover {
    border-color: ${({ theme }) => theme.colors.border.dark};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.03)'};
  }
`

const ForeignRuleName = styled.span`
  font-weight: 700;
`

const ForeignRuleMeta = styled.span`
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const ForeignRuleRelation = styled.span`
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.07)' : 'rgba(0, 0, 0, 0.05)'};
`
