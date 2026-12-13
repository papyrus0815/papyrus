/**
 * 병기·장비 상세 — `/weapons/:kindSlug/:weaponId`.
 *
 * 제원·운용국·제조와 함께, 이 병기가 투입된 사건 진영(SideWeapon 역참조)을 연대순으로 보여준다.
 * 평평한 구획(헤어라인)만 쓴다 — 카드 안 카드 없음.
 */
import React, { useState } from 'react'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FiArrowLeft, FiEdit2, FiTrash2 } from 'react-icons/fi'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import styled from 'styled-components'

import {
  DIGIT_DISPLAY,
  ledgerChipFill,
  ledgerHairline,
  ledgerHairlineStrong,
  ledgerHoverFill,
} from '@/entities/event/ui/ledger-tokens'
import { getUploadImageUrl } from '@/shared/api/upload'
import {
  OPERATIONAL_STATUS_LABELS,
  WEAPON_KIND_LABELS,
  WEAPON_SPEC_FIELDS,
  type WeaponDeployment,
  formatServicePeriod,
  formatWeaponYear,
  weaponApi,
  weaponCategoryLabel,
  weaponKindFromSlug,
  weaponQueryKeys,
} from '@/shared/api/weapon'
import { useDocumentTitle } from '@/shared/hooks/use-document-title.hook'
import { pathKeys } from '@/shared/router'
import { confirm } from '@/shared/ui/confirm-dialog'
import { notify } from '@/shared/ui/toast'
import { WeaponFormModal } from '@/widgets/weapon/weapon-form-modal'

function readListSearch(state: unknown): string {
  if (state && typeof state === 'object' && 'listSearch' in state) {
    const value = (state as { listSearch?: unknown }).listSearch
    return typeof value === 'string' ? value : ''
  }
  return ''
}

function formatEventPeriod(item: WeaponDeployment): string {
  const start = formatWeaponYear(item.eventStartYear)
  const end = formatWeaponYear(item.eventEndYear)
  if (!start) return ''
  return end && end !== start ? `${start}–${end}` : start
}

const formatNumber = (value: number) =>
  Number.isInteger(value) ? value.toLocaleString('ko-KR') : value.toLocaleString('ko-KR', { maximumFractionDigits: 2 })

export function WeaponDetailPage() {
  const { kindSlug, weaponId } = useParams<{ kindSlug: string; weaponId: string }>()
  const kind = weaponKindFromSlug(kindSlug)
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()
  const [editOpen, setEditOpen] = useState(false)
  const listSearch = readListSearch(location.state)
  const backToList = () => navigate(`${pathKeys.weapons.list()}${listSearch}`)

  const detailQuery = useQuery({
    queryKey: weaponQueryKeys.detail(kind ?? 'WEAPON', weaponId ?? ''),
    queryFn: () => weaponApi.getById(kind!, weaponId!),
    enabled: Boolean(kind && weaponId),
  })
  const weapon = detailQuery.data
  useDocumentTitle(weapon ? `${weapon.name} · 병기` : '병기·장비')

  const deleteMutation = useMutation({
    mutationFn: () => weaponApi.remove(weapon!.kind, weapon!.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: weaponQueryKeys.all })
      notify.success('삭제했습니다')
      backToList()
    },
    onError: (err: unknown) => notify.error(err instanceof Error ? err.message : '삭제하지 못했습니다'),
  })

  const handleDelete = async () => {
    if (!weapon) return
    const ok = await confirm({
      title: `${weapon.name} 삭제`,
      message: '이 병기·장비를 카탈로그에서 지웁니다. 되돌릴 수 없습니다.',
      confirmLabel: '삭제',
      danger: true,
    })
    if (ok) deleteMutation.mutate()
  }

  if (!kind || !weaponId) {
    return <StateBox>주소가 올바르지 않습니다.</StateBox>
  }
  if (detailQuery.isLoading) return <StateBox>불러오는 중…</StateBox>
  if (detailQuery.isError || !weapon) {
    return (
      <StateBox role="alert">
        병기를 찾지 못했습니다.{' '}
        <TextButton type="button" onClick={backToList}>
          목록으로
        </TextButton>
      </StateBox>
    )
  }

  const categoryLabel = weaponCategoryLabel(weapon.kind, weapon.category)
  const imageSrc = weapon.imageUrl ? getUploadImageUrl(weapon.imageUrl) : ''
  const specRows = WEAPON_SPEC_FIELDS[weapon.kind]
    .map((field) => {
      const raw = weapon.specs[field.key]
      if (raw == null || raw === '') return null
      const text =
        field.type === 'enum'
          ? (field.options?.find((option) => option.value === raw)?.label ?? String(raw))
          : `${formatNumber(Number(raw))}${field.unit ? ` ${field.unit}` : ''}`
      return { key: field.key, label: field.label, text }
    })
    .filter((row): row is { key: string; label: string; text: string } => row !== null)

  const servicePeriod = formatServicePeriod(weapon)
  const infoRows: Array<{ label: string; value: React.ReactNode }> = [
    {
      label: '운용국',
      value: weapon.countryName ? (
        (weapon.historicalCountryId ?? weapon.countryId) ? (
          <Link to={pathKeys.countryDetail((weapon.historicalCountryId ?? weapon.countryId) as string)}>
            {weapon.countryFlagEmoji ? `${weapon.countryFlagEmoji} ` : ''}
            {weapon.countryName}
          </Link>
        ) : (
          weapon.countryName
        )
      ) : null,
    },
    {
      label: '제조',
      value: weapon.manufacturerCompanyId ? (
        <Link to={pathKeys.companies.detail(weapon.manufacturerCompanyId)}>{weapon.manufacturerName}</Link>
      ) : (
        weapon.manufacturerName
      ),
    },
    { label: '운용 기간', value: servicePeriod || null },
    { label: '상태', value: weapon.status ? OPERATIONAL_STATUS_LABELS[weapon.status] : null },
    { label: '무장', value: weapon.armament },
    { label: '특징', value: weapon.features },
    /* 함선만 — 배속 부대·건조 시설·기공/진수 */
    {
      label: '배속 부대',
      value: weapon.vessel?.militaryUnit ? (
        <Link to={pathKeys.militaryUnitDetail(weapon.vessel.militaryUnit.id)}>
          {weapon.vessel.militaryUnit.name}
        </Link>
      ) : null,
    },
    {
      label: '건조 시설',
      value: weapon.vessel?.builtAtFacility ? (
        <Link to={pathKeys.companies.detail(weapon.vessel.builtAtFacility.companyId)}>
          {weapon.vessel.builtAtFacility.name ?? '이름 없는 시설'}
        </Link>
      ) : null,
    },
    {
      label: '기공 · 진수',
      value:
        weapon.vessel && (weapon.vessel.keelLaidDate || weapon.vessel.launchedDate)
          ? `${weapon.vessel.keelLaidDate ?? '?'} – ${weapon.vessel.launchedDate ?? '?'}`
          : null,
    },
  ].filter((row) => row.value)

  return (
    <PageCanvas>
      <TopBar>
        <BackButton type="button" onClick={backToList}>
          <FiArrowLeft size={14} />
          병기·장비 총람
        </BackButton>
        <TopActions>
          <ActionButton type="button" onClick={() => setEditOpen(true)}>
            <FiEdit2 size={13} />
            수정
          </ActionButton>
          <ActionButton
            type="button"
            $danger
            onClick={() => void handleDelete()}
            disabled={deleteMutation.isPending || weapon.deployments.length > 0}
            title={
              weapon.deployments.length > 0
                ? '사건에 투입된 기록이 있어 지울 수 없습니다 — 사건 진영에서 먼저 빼 주세요'
                : undefined
            }
          >
            <FiTrash2 size={13} />
            삭제
          </ActionButton>
        </TopActions>
      </TopBar>

      <Body>
        <Hero>
          <HeroText>
            <Eyebrow>
              {WEAPON_KIND_LABELS[weapon.kind]}
              {categoryLabel ? <> · {categoryLabel}</> : null}
            </Eyebrow>
            <Title>{weapon.name}</Title>
            {weapon.description ? <Description>{weapon.description}</Description> : null}
          </HeroText>
          {imageSrc ? <HeroImage src={imageSrc} alt={weapon.name} /> : null}
        </Hero>

        <Columns>
          <Section aria-labelledby="weapon-info-heading">
            <SectionTitle id="weapon-info-heading">기본 정보</SectionTitle>
            {infoRows.length > 0 ? (
              <InfoList>
                {infoRows.map((row) => (
                  <React.Fragment key={row.label}>
                    <dt>{row.label}</dt>
                    <dd>{row.value}</dd>
                  </React.Fragment>
                ))}
              </InfoList>
            ) : (
              <EmptyLine>적힌 정보가 없습니다.</EmptyLine>
            )}
          </Section>

          <Section aria-labelledby="weapon-spec-heading">
            <SectionTitle id="weapon-spec-heading">제원</SectionTitle>
            {specRows.length > 0 ? (
              <InfoList>
                {specRows.map((row) => (
                  <React.Fragment key={row.key}>
                    <dt>{row.label}</dt>
                    <dd className="num">{row.text}</dd>
                  </React.Fragment>
                ))}
              </InfoList>
            ) : (
              <EmptyLine>
                제원이 아직 없습니다.{' '}
                <TextButton type="button" onClick={() => setEditOpen(true)}>
                  적기
                </TextButton>
              </EmptyLine>
            )}
          </Section>
        </Columns>

        <Section aria-labelledby="weapon-deploy-heading">
          <SectionTitle id="weapon-deploy-heading">
            투입된 사건 <Count>{weapon.deployments.length}</Count>
          </SectionTitle>
          {weapon.deployments.length === 0 ? (
            <EmptyLine>사건 진영의 '투입 병기'에서 이 장비를 고르면 여기에 모입니다.</EmptyLine>
          ) : (
            <DeployTable>
              <thead>
                <tr>
                  <th>사건</th>
                  <th>진영</th>
                  <th>투입 부대</th>
                  <th className="num">수량</th>
                  <th className="num">손실</th>
                  <th>역할</th>
                </tr>
              </thead>
              <tbody>
                {weapon.deployments.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <Link to={pathKeys.events.detail(item.eventId)}>{item.eventTitle}</Link>
                      {formatEventPeriod(item) ? <Period>{formatEventPeriod(item)}</Period> : null}
                    </td>
                    <td>
                      <SideName>
                        <SideDot style={{ background: item.sideColor ?? undefined }} aria-hidden />
                        {item.sideName}
                      </SideName>
                    </td>
                    <td>{item.deployedUnitName ?? <Muted>—</Muted>}</td>
                    <td className="num">{item.quantity != null ? formatNumber(item.quantity) : <Muted>—</Muted>}</td>
                    <td className="num">{item.lost != null ? formatNumber(item.lost) : <Muted>—</Muted>}</td>
                    <td>{item.role ?? <Muted>—</Muted>}</td>
                  </tr>
                ))}
              </tbody>
            </DeployTable>
          )}
        </Section>
      </Body>

      <WeaponFormModal isOpen={editOpen} onClose={() => setEditOpen(false)} editing={weapon} />
    </PageCanvas>
  )
}

export default WeaponDetailPage

const PageCanvas = styled.div`
  display: flex;
  flex-direction: column;
  width: 100%;
  padding-bottom: 56px;
`

const TopBar = styled.header`
  position: sticky;
  top: 0;
  z-index: 15;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 42px;
  padding: 6px 16px;
  border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
`

const BackButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 6px;
  border: none;
  border-radius: 6px;
  background: transparent;
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }
`

const TopActions = styled.div`
  display: inline-flex;
  gap: 6px;
`

const ActionButton = styled.button<{ $danger?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 11px;
  border-radius: 7px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: transparent;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme, $danger }) => ($danger ? theme.colors.error : theme.colors.text.secondary)};
  cursor: pointer;

  &:hover:not(:disabled) {
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }
  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

const Body = styled.div`
  display: flex;
  flex-direction: column;
  gap: 28px;
  width: 100%;
  max-width: 1080px;
  margin: 0 auto;
  padding: 24px 24px 0;
  box-sizing: border-box;
`

const Hero = styled.div`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 24px;

  @media (max-width: 720px) {
    flex-direction: column-reverse;
  }
`

const HeroText = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
`

const Eyebrow = styled.div`
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const Title = styled.h1`
  margin: 0;
  font-size: 24px;
  font-weight: 800;
  letter-spacing: -0.025em;
  color: ${({ theme }) => theme.colors.text.primary};
`

const Description = styled.p`
  margin: 4px 0 0;
  max-width: 680px;
  font-size: 14px;
  line-height: 1.7;
  white-space: pre-wrap;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const HeroImage = styled.img`
  width: 280px;
  max-width: 100%;
  aspect-ratio: 4 / 3;
  object-fit: cover;
  border-radius: 8px;
  flex-shrink: 0;
`

const Columns = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 28px 40px;

  @media (max-width: 860px) {
    grid-template-columns: 1fr;
  }
`

const Section = styled.section`
  display: flex;
  flex-direction: column;
  min-width: 0;
`

const SectionTitle = styled.h2`
  margin: 0;
  padding-bottom: 8px;
  font-size: 13px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  border-bottom: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
`

const Count = styled.span`
  margin-left: 4px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  ${DIGIT_DISPLAY}
`

const InfoList = styled.dl`
  display: grid;
  grid-template-columns: 112px minmax(0, 1fr);
  margin: 0;

  dt,
  dd {
    margin: 0;
    padding: 9px 0;
    font-size: 13px;
    border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  }

  dt {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }

  dd {
    color: ${({ theme }) => theme.colors.text.primary};
    overflow-wrap: anywhere;
  }

  dd.num {
    ${DIGIT_DISPLAY}
  }

  a {
    color: inherit;
    text-decoration: underline;
    text-underline-offset: 2px;
  }
`

const EmptyLine = styled.p`
  margin: 0;
  padding: 14px 0;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const TextButton = styled.button`
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
`

const DeployTable = styled.table`
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;

  th {
    padding: 8px 10px 8px 0;
    text-align: left;
    font-size: 11.5px;
    font-weight: 600;
    color: ${({ theme }) => theme.colors.text.tertiary};
    border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
    white-space: nowrap;
  }

  td {
    padding: 9px 10px 9px 0;
    color: ${({ theme }) => theme.colors.text.secondary};
    border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
    vertical-align: top;
  }

  .num {
    text-align: right;
    ${DIGIT_DISPLAY}
  }

  a {
    font-weight: 600;
    color: ${({ theme }) => theme.colors.text.primary};
    text-decoration: none;

    &:hover {
      text-decoration: underline;
    }
  }
`

const Period = styled.span`
  margin-left: 8px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  ${DIGIT_DISPLAY}
`

const SideName = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
`

const SideDot = styled.span`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
  background: ${({ theme }) => ledgerChipFill(theme.mode)};
`

const Muted = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  opacity: 0.7;
`

const StateBox = styled.div`
  padding: 64px 16px;
  text-align: center;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`
