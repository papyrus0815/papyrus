/**
 * 출생 / 사망 / 묘소·안장 카드 + 통합 Google 지도 공간 뷰포트 — 개요 탭.
 * - 당대 지명 표기(historicalLabel)와 현대 정본 위치(Place)를 명확히 분리 표기
 * - 복수 학설(일설 ALTERNATIVE / 논쟁 DISPUTED) 및 추정(PROBABLE) 층위 표시
 * - 클릭 한 번으로 카드 하단에서 출생·사망·묘소·일설 Google 지도(일반/위성/거리뷰) 및 전체 동선 확인
 */
import { useMemo, useState } from 'react'

import {
  LuExternalLink,
  LuFlower2,
  LuMap,
  LuMapPin,
  LuRoute,
  LuSunrise,
  LuSunset,
} from 'react-icons/lu'
import styled from 'styled-components'

import {
  type PersonPlaceRecord,
  buildPersonPlaceGoogleMapsUrls,
} from '@/shared/lib/person-place-google-map.lib'
import { formatFloruit } from '@/shared/lib/lifespan-text'
import {
  DEATH_AGENT_ROLE_LABELS,
  DEATH_TYPES_WITH_AGENTS,
  type PersonDeathAgent,
  describeDeathAgent,
} from '@/shared/api/person-death-agent'

import { DEATH_TYPE_LABELS } from './helpers'
import {
  BirthMarkerPill,
  DeathCauseText,
  DeathInfoRow,
  DeathNoteText,
  DeathTypePill,
  LifeCard,
  LifeCardAge,
  LifeCardGrid,
  LifeCardHeader,
  LifeCardIconWrap,
  LifeCardLabel,
  LifeCardRow,
  LifeCardTitle,
  LifeCardValue,
  LifeDate,
} from './person-detail-panel.styles'
import {
  ALL_TRAJECTORY_KEY,
  PersonSpatialMapPanel,
  type PersonSpatialStop,
} from './person-spatial-map-panel'
import type { PersonDetailData } from './types'

import { VisuallyHidden } from '@/shared/ui/visually-hidden'

interface BirthDeathCardsProps {
  person: PersonDetailData
  /** formatDateKo 결과 — 빈 문자열이면 미표시 */
  birthDateStr: string
  deathDateStr: string
  ageAtDeath: number | null
  /** 이 인물의 죽음에 관여한 쪽(실행·배후·공모) — 사망 카드 '가해' 줄 */
  deathAgents?: PersonDeathAgent[]
  /** 가해 인물 칩 클릭 → 인물 상세 */
  onPersonClick?: (personId: string) => void
  /** '가해자 적기' — 없으면(읽기 전용) 편집 진입을 두지 않는다 */
  onEditDeathAgents?: () => void
}

function resolveRoleStops(params: {
  role: 'BIRTH' | 'DEATH' | 'BURIAL'
  roleLabel: string
  records: PersonPlaceRecord[]
  fallbackPlace?: PersonDetailData['birthPlace']
  fallbackHistoricalLabel?: string | null
  fallbackLegacyText?: string | null
  fallbackCity?: PersonDetailData['birthCity']
  fallbackDivision?: PersonDetailData['birthAdminDivision']
  fallbackCountryName?: string | null
  dateLabel?: string | null
}): PersonSpatialStop[] {
  const matching = params.records.filter((r) => r.role === params.role)
  if (matching.length > 0) {
    return matching.map((r, idx) => {
      const displayLabel =
        r.historicalLabel?.trim() ||
        r.place?.name?.trim() ||
        params.fallbackLegacyText?.trim() ||
        ''
      const modernName = r.place?.name?.trim() ?? null
      const modernAddr = r.place?.modernAddress?.trim() ?? null
      const modernSubtitle =
        modernName && modernName !== displayLabel
          ? modernName
          : modernAddr && modernAddr !== displayLabel
            ? modernAddr
            : null
      return {
        key: r.id ?? `${params.role}-${idx}`,
        role: params.role,
        roleLabel: params.roleLabel,
        estimateRole: r.estimateRole ?? 'PREFERRED',
        certainty: r.certainty ?? 'CERTAIN',
        displayLabel,
        modernSubtitle,
        countryName:
          r.country?.name ??
          r.place?.countryName ??
          params.fallbackCountryName ??
          null,
        dateLabel: params.dateLabel ?? null,
        note: r.note ?? null,
        place: r.place ?? null,
      }
    }).filter((s) => Boolean(s.displayLabel))
  }

  // 레거시/모의 테스트 데이터 폴백 (PersonPlace 배열이 아직 없을 때)
  const displayLabel =
    params.fallbackHistoricalLabel?.trim() ||
    params.fallbackPlace?.name?.trim() ||
    params.fallbackCity?.name?.trim() ||
    params.fallbackDivision?.name?.trim() ||
    params.fallbackLegacyText?.trim() ||
    ''

  if (!displayLabel) return []

  const modernName = params.fallbackPlace?.name?.trim() ?? null
  const modernSubtitle =
    modernName && modernName !== displayLabel ? modernName : null

  return [
    {
      key: `${params.role}-fallback`,
      role: params.role,
      roleLabel: params.roleLabel,
      estimateRole: 'PREFERRED',
      certainty: /(?:지명\s*미상|정확한\s*장소\s*미상)/.test(displayLabel)
        ? 'UNKNOWN'
        : 'CERTAIN',
      displayLabel,
      modernSubtitle,
      countryName:
        params.fallbackPlace?.countryName ?? params.fallbackCountryName ?? null,
      dateLabel: params.dateLabel ?? null,
      note: null,
      place: params.fallbackPlace ?? null,
      fallbackLat:
        params.fallbackCity?.latitude ?? params.fallbackDivision?.centerLat ?? null,
      fallbackLng:
        params.fallbackCity?.longitude ?? params.fallbackDivision?.centerLng ?? null,
    },
  ]
}

export function BirthDeathCards({
  person: p,
  birthDateStr,
  deathDateStr,
  ageAtDeath,
  deathAgents = [],
  onPersonClick,
  onEditDeathAgents,
}: BirthDeathCardsProps) {
  const [openStopKey, setOpenStopKey] = useState<string | null>(null)

  const birthPlaceAff = p.countryAffiliations?.find(
    (aff) => aff.affiliationType === 'BIRTH_PLACE',
  )
  const birthCountry =
    birthPlaceAff?.historicalCountry?.name ?? birthPlaceAff?.country?.name ?? null

  const deathPlaceAff = p.countryAffiliations?.find(
    (aff) => aff.affiliationType === 'DEATH_PLACE',
  )
  const deathCountry =
    deathPlaceAff?.historicalCountry?.name ?? deathPlaceAff?.country?.name ?? null

  const fallbackCountryName = p.country?.name ?? null
  const allPlaceRecords = useMemo(() => p.places ?? [], [p.places])

  const birthStops = useMemo(
    () =>
      resolveRoleStops({
        role: 'BIRTH',
        roleLabel: '출생지',
        records: allPlaceRecords,
        fallbackPlace: p.birthPlace,
        fallbackHistoricalLabel: p.birthPlaceHistoricalLabel,
        fallbackLegacyText: p.birthPlaceText,
        fallbackCity: p.birthCity,
        fallbackDivision: p.birthAdminDivision,
        fallbackCountryName: birthPlaceAff?.country?.name ?? fallbackCountryName,
        dateLabel: birthDateStr || null,
      }),
    [
      allPlaceRecords,
      p.birthPlace,
      p.birthPlaceHistoricalLabel,
      p.birthPlaceText,
      p.birthCity,
      p.birthAdminDivision,
      birthPlaceAff?.country?.name,
      fallbackCountryName,
      birthDateStr,
    ],
  )

  const deathStops = useMemo(
    () =>
      resolveRoleStops({
        role: 'DEATH',
        roleLabel: '사망지',
        records: allPlaceRecords,
        fallbackPlace: p.deathPlace,
        fallbackHistoricalLabel: p.deathPlaceHistoricalLabel,
        fallbackLegacyText: p.deathPlaceText,
        fallbackCity: p.deathCity,
        fallbackDivision: p.deathAdminDivision,
        fallbackCountryName: deathPlaceAff?.country?.name ?? fallbackCountryName,
        dateLabel: deathDateStr || null,
      }),
    [
      allPlaceRecords,
      p.deathPlace,
      p.deathPlaceHistoricalLabel,
      p.deathPlaceText,
      p.deathCity,
      p.deathAdminDivision,
      deathPlaceAff?.country?.name,
      fallbackCountryName,
      deathDateStr,
    ],
  )

  const burialStops = useMemo(
    () =>
      resolveRoleStops({
        role: 'BURIAL',
        roleLabel: '묘소·안장지',
        records: allPlaceRecords,
        fallbackPlace: p.burialPlace,
        fallbackHistoricalLabel: p.burialPlaceHistoricalLabel,
        fallbackCountryName,
      }),
    [
      allPlaceRecords,
      p.burialPlace,
      p.burialPlaceHistoricalLabel,
      fallbackCountryName,
    ],
  )

  const allMappableStops = useMemo(
    () =>
      [...birthStops, ...deathStops, ...burialStops].filter(
        (s) => s.certainty !== 'UNKNOWN' || s.place?.latitude != null,
      ),
    [birthStops, deathStops, burialStops],
  )

  const pinnedStopsCount = useMemo(
    () =>
      allMappableStops.filter(
        (s) =>
          (s.place?.latitude != null && s.place?.longitude != null) ||
          (s.fallbackLat != null && s.fallbackLng != null),
      ).length,
    [allMappableStops],
  )

  const primaryBirthStop = birthStops[0] ?? null
  const altBirthStops = birthStops.slice(1)
  const primaryDeathStop = deathStops[0] ?? null
  const altDeathStops = deathStops.slice(1)
  const primaryBurialStop = burialStops[0] ?? null
  const altBurialStops = burialStops.slice(1)

  const floruitStartSigned =
    p.floruitStartYear != null
      ? ((p.floruitStartEra ?? p.floruitEra) === 'BC'
          ? -p.floruitStartYear
          : p.floruitStartYear)
      : null
  const floruitEndSigned =
    p.floruitEndYear != null
      ? ((p.floruitEndEra ?? p.floruitEra) === 'BC'
          ? -p.floruitEndYear
          : p.floruitEndYear)
      : null
  const floruitLabel =
    !birthDateStr && !deathDateStr
      ? formatFloruit(floruitStartSigned, floruitEndSigned)
      : ''

  const hasBirthExtra =
    !!primaryBirthStop ||
    !!birthCountry ||
    !!p.illegitimate ||
    !!p.birthNote
  const hasDeathExtra =
    !!primaryDeathStop ||
    !!deathCountry ||
    !!p.deathType ||
    !!p.deathCause ||
    !!p.deathNote ||
    deathAgents.length > 0
  const hasBurial = !!primaryBurialStop || !!p.burialNote

  if (!hasBirthExtra && !hasDeathExtra && !hasBurial) return null

  const hasBirth =
    !!birthDateStr ||
    hasBirthExtra ||
    !!p.isBirthDateUnknown ||
    !!floruitLabel
  const hasDeath =
    !!deathDateStr ||
    hasDeathExtra ||
    !!p.isDeathDateUnknown
  if (!hasBirth && !hasDeath && !hasBurial) return null

  const toggleStopOnMap = (key: string) => {
    setOpenStopKey((prev) => (prev === key ? null : key))
  }

  const renderPlaceBlock = (
    primaryStop: PersonSpatialStop,
    altStops: PersonSpatialStop[],
  ) => {
    const canMap =
      primaryStop.certainty !== 'UNKNOWN' ||
      primaryStop.place?.latitude != null
    const mapUrls = canMap
      ? buildPersonPlaceGoogleMapsUrls({
          place: primaryStop.place,
          fallbackLat: primaryStop.fallbackLat,
          fallbackLng: primaryStop.fallbackLng,
          historicalLabel: primaryStop.displayLabel,
          countryName: primaryStop.countryName,
        })
      : null
    const isExpandedForThis = openStopKey === primaryStop.key

    return (
      <PlaceValueStack>
        <PlacePrimaryLine>
          <span>{primaryStop.displayLabel}</span>
          {primaryStop.certainty === 'PROBABLE' && (
            <MetaBadge $tone="probable">추정</MetaBadge>
          )}
          {primaryStop.certainty === 'UNKNOWN' && (
            <MetaBadge $tone="unknown">세부 미상</MetaBadge>
          )}

          {mapUrls && (
            <MapActionInline>
              <InlineMapToggle
                type="button"
                $active={isExpandedForThis}
                onClick={() => toggleStopOnMap(primaryStop.key)}
                title={isExpandedForThis ? '지도 닫기' : '구글 지도로 위치 보기'}
                aria-label={isExpandedForThis ? '구글 지도 닫기' : '구글 지도 펼치기'}
                aria-expanded={isExpandedForThis}
              >
                <LuMap size={13} aria-hidden="true" />
              </InlineMapToggle>

              <InlineExternalAnchor
                href={mapUrls.externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="새 탭에서 Google 지도 열기"
                aria-label={`${primaryStop.displayLabel} 새 탭 Google 지도 열기`}
              >
                <LuExternalLink size={12} aria-hidden="true" />
              </InlineExternalAnchor>
            </MapActionInline>
          )}
        </PlacePrimaryLine>

        {primaryStop.modernSubtitle && (
          <ModernEquivalentLine>
            현대 위치: {primaryStop.modernSubtitle}
          </ModernEquivalentLine>
        )}

        {primaryStop.note && (
          <PlaceClaimNote>{primaryStop.note}</PlaceClaimNote>
        )}

        {altStops.length > 0 && (
          <AltClaimsList>
            {altStops.map((alt) => {
              const altActive = openStopKey === alt.key
              return (
                <AltClaimRow key={alt.key}>
                  <MetaBadge $tone="alt">
                    {alt.estimateRole === 'DISPUTED' ? '논쟁' : '일설'}
                  </MetaBadge>
                  <span>{alt.displayLabel}</span>
                  {alt.certainty !== 'UNKNOWN' && (
                    <InlineMapToggle
                      type="button"
                      $active={altActive}
                      onClick={() => toggleStopOnMap(alt.key)}
                      title="구글 지도로 위치 보기"
                      aria-label={`${alt.displayLabel} 구글 지도 ${altActive ? '닫기' : '펼치기'}`}
                    >
                      <LuMap size={12} aria-hidden="true" />
                    </InlineMapToggle>
                  )}
                </AltClaimRow>
              )
            })}
          </AltClaimsList>
        )}
      </PlaceValueStack>
    )
  }

  const personDisplayName = [p.surname, p.name].filter(Boolean).join(' ') || p.name

  return (
    <div>
      <LifeCardGrid>
        {hasBirth && (
          <LifeCard $tone="birth" aria-label="출생 정보">
            <LifeCardHeader>
              <LifeCardIconWrap $tone="birth">
                <LuSunrise size={16} aria-hidden="true" />
              </LifeCardIconWrap>
              <LifeCardTitle>출생</LifeCardTitle>
              {p.illegitimate && <BirthMarkerPill>서출</BirthMarkerPill>}
            </LifeCardHeader>
            {birthDateStr ? (
              <LifeDate>
                {birthDateStr}
                {p.isBirthDateApproximate ? '경' : ''}
              </LifeDate>
            ) : p.isBirthDateUnknown ? (
              <LifeDate $muted>날짜 미상</LifeDate>
            ) : null}
            {floruitLabel && (
              <LifeCardRow>
                <LifeCardLabel>활동시기</LifeCardLabel>
                <LifeCardValue>{floruitLabel}</LifeCardValue>
              </LifeCardRow>
            )}
            {primaryBirthStop && (
              <LifeCardRow>
                <LifeCardLabel $icon title="장소">
                  <LuMapPin size={13} aria-hidden="true" />
                  <VisuallyHidden>장소</VisuallyHidden>
                </LifeCardLabel>
                <LifeCardValue>
                  {renderPlaceBlock(primaryBirthStop, altBirthStops)}
                </LifeCardValue>
              </LifeCardRow>
            )}
            {birthCountry && (
              <LifeCardRow>
                <LifeCardLabel>출생국</LifeCardLabel>
                <LifeCardValue>{birthCountry}</LifeCardValue>
              </LifeCardRow>
            )}
            {p.birthNote && <DeathNoteText>{p.birthNote}</DeathNoteText>}
          </LifeCard>
        )}

        {hasDeath && (
          <LifeCard $tone="death" aria-label="사망 정보">
            <LifeCardHeader>
              <LifeCardIconWrap $tone="death">
                <LuSunset size={16} aria-hidden="true" />
              </LifeCardIconWrap>
              <LifeCardTitle>사망</LifeCardTitle>
              {onEditDeathAgents &&
                (deathAgents.length > 0 ||
                  (DEATH_TYPES_WITH_AGENTS as readonly string[]).includes(p.deathType ?? '')) && (
                  <AgentEditButton type="button" onClick={onEditDeathAgents}>
                    {deathAgents.length > 0 ? '가해자 편집' : '가해자 적기'}
                  </AgentEditButton>
                )}
              {ageAtDeath != null && (
                <LifeCardAge>
                  향년{' '}
                  {p.isBirthDateApproximate || p.isDeathDateApproximate
                    ? '약 '
                    : ''}
                  {ageAtDeath}세
                </LifeCardAge>
              )}
            </LifeCardHeader>
            {deathDateStr ? (
              <LifeDate>
                {deathDateStr}
                {p.isDeathDateApproximate ? '경' : ''}
              </LifeDate>
            ) : p.isDeathDateUnknown ? (
              <LifeDate $muted>날짜 미상</LifeDate>
            ) : null}
            {primaryDeathStop && (
              <LifeCardRow>
                <LifeCardLabel $icon title="장소">
                  <LuMapPin size={13} aria-hidden="true" />
                  <VisuallyHidden>장소</VisuallyHidden>
                </LifeCardLabel>
                <LifeCardValue>
                  {renderPlaceBlock(primaryDeathStop, altDeathStops)}
                </LifeCardValue>
              </LifeCardRow>
            )}
            {deathCountry && (
              <LifeCardRow>
                <LifeCardLabel>사망국</LifeCardLabel>
                <LifeCardValue>{deathCountry}</LifeCardValue>
              </LifeCardRow>
            )}
            {(p.deathType || p.deathCause) && (
              <LifeCardRow>
                <LifeCardLabel>유형</LifeCardLabel>
                <DeathInfoRow>
                  {p.deathType && (
                    <DeathTypePill>
                      {DEATH_TYPE_LABELS[p.deathType] ?? p.deathType}
                    </DeathTypePill>
                  )}
                  {p.deathCause && (
                    <DeathCauseText>{p.deathCause}</DeathCauseText>
                  )}
                </DeathInfoRow>
              </LifeCardRow>
            )}
            {deathAgents.length > 0 && (
              <LifeCardRow>
                <LifeCardLabel>가해</LifeCardLabel>
                <AgentChipList aria-label="죽음에 관여한 쪽">
                  {deathAgents.map((agent) => {
                    const { name, personId } = describeDeathAgent(agent)
                    return (
                      <li key={agent.id} title={agent.note ?? undefined}>
                        <span className="role">{DEATH_AGENT_ROLE_LABELS[agent.role]}</span>
                        {personId && onPersonClick ? (
                          <AgentLinkButton type="button" onClick={() => onPersonClick(personId)}>
                            {name}
                          </AgentLinkButton>
                        ) : (
                          <span className="name">{name}</span>
                        )}
                      </li>
                    )
                  })}
                </AgentChipList>
              </LifeCardRow>
            )}
            {p.deathNote && <DeathNoteText>{p.deathNote}</DeathNoteText>}
          </LifeCard>
        )}

        {hasBurial && (
          <BurialLifeCard aria-label="묘소 및 안장 정보">
            <LifeCardHeader>
              <BurialIconWrap>
                <LuFlower2 size={16} aria-hidden="true" />
              </BurialIconWrap>
              <LifeCardTitle>묘소·안장</LifeCardTitle>
            </LifeCardHeader>
            {primaryBurialStop && (
              <LifeCardRow>
                <LifeCardLabel $icon title="장소">
                  <LuMapPin size={13} aria-hidden="true" />
                  <VisuallyHidden>장소</VisuallyHidden>
                </LifeCardLabel>
                <LifeCardValue>
                  {renderPlaceBlock(primaryBurialStop, altBurialStops)}
                </LifeCardValue>
              </LifeCardRow>
            )}
            {p.burialNote && <DeathNoteText>{p.burialNote}</DeathNoteText>}
          </BurialLifeCard>
        )}
      </LifeCardGrid>

      {pinnedStopsCount >= 2 && openStopKey === null && (
        <QuickTrajectoryBar>
          <QuickTrajectoryBtn
            type="button"
            onClick={() => setOpenStopKey(ALL_TRAJECTORY_KEY)}
          >
            <LuRoute size={13} aria-hidden="true" />
            <span>
              출생·사망{hasBurial ? '·묘소' : ''} 동선 지도 · {pinnedStopsCount}곳
            </span>
          </QuickTrajectoryBtn>
        </QuickTrajectoryBar>
      )}

      {openStopKey !== null && allMappableStops.length > 0 && (
        <PersonSpatialMapPanel
          personName={personDisplayName}
          stops={allMappableStops}
          activeStopKey={openStopKey}
          onSelectStopKey={(nextKey) => setOpenStopKey(nextKey)}
          onClose={() => setOpenStopKey(null)}
        />
      )}
    </div>
  )
}

const PlaceValueStack = styled.div`
  display: flex;
  flex-direction: column;
  gap: 3px;
`

const PlacePrimaryLine = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
`

const ModernEquivalentLine = styled.div`
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const PlaceClaimNote = styled.div`
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
  line-height: 1.4;
`

const MapActionInline = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
`

/** 지도 펼치기 — 글자 없는 둥근 아이콘 버튼(이름은 aria-label·title) */
const InlineMapToggle = styled.button<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: none;
  border-radius: 50%;
  font: inherit;
  cursor: pointer;
  background: ${({ $active, theme }) =>
    $active ? theme.colors.background.secondary : 'transparent'};
  color: ${({ $active, theme }) =>
    $active ? theme.colors.text.primary : theme.colors.text.tertiary};

  &:hover {
    background: ${({ theme }) => theme.colors.background.secondary};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const InlineExternalAnchor = styled.a`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  color: ${({ theme }) => theme.colors.text.tertiary};
  text-decoration: none;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => theme.colors.background.secondary};
  }
`

const MetaBadge = styled.span<{ $tone: 'probable' | 'unknown' | 'alt' }>`
  display: inline-flex;
  align-items: center;
  height: 18px;
  padding: 0 6px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 700;
  background: ${({ $tone, theme }) =>
    $tone === 'alt'
      ? theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.18)'
        : 'rgba(128, 128, 128, 0.1)'
      : $tone === 'probable'
        ? theme.mode === 'dark'
          ? 'rgba(245, 158, 11, 0.16)'
          : 'rgba(245, 158, 11, 0.1)'
        : theme.mode === 'dark'
          ? 'rgba(140, 140, 140, 0.16)'
          : 'rgba(115, 115, 115, 0.1)'};
  color: ${({ $tone, theme }) =>
    $tone === 'alt'
      ? theme.mode === 'dark'
        ? '#d8b4fe'
        : '#7e22ce'
      : $tone === 'probable'
        ? theme.mode === 'dark'
          ? '#fcd34d'
          : '#b45309'
        : theme.colors.text.tertiary};
`

const AltClaimsList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 3px;
  padding-top: 4px;
  border-top: 1px dashed
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.1)'
        : 'rgba(0, 0, 0, 0.1)'};
`

const AltClaimRow = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

/** 묘소·안장 — 출생·사망과 같은 납작한 칸, 꽃 아이콘만 분홍 */
const BurialLifeCard = styled.section`
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
`

const BurialIconWrap = styled.span`
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f9a8d4' : '#db2777')};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(244, 114, 182, 0.14)' : 'rgba(236, 72, 153, 0.1)'};
`

const QuickTrajectoryBar = styled.div`
  display: flex;
  justify-content: flex-end;
  margin-top: 10px;
`

const QuickTrajectoryBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 12px;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => theme.colors.background.secondary};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

/** 사망 카드 머리의 '가해자 적기' — 글자 버튼(카드 안에 또 다른 상자를 세우지 않는다) */
const AgentEditButton = styled.button`
  margin-left: auto;
  padding: 0;
  font-size: 12px;
  font-weight: 600;
  border: none;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.text.tertiary};
  background: transparent;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    text-decoration: underline;
    text-underline-offset: 2px;
  }
`

/** '실행 안중근 · 배후 프레데군트' — 역할은 옅게, 이름은 굵게. 인물로 등록된 이름만 링크 */
const AgentChipList = styled.ul`
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 13px;

  li {
    display: inline-flex;
    align-items: baseline;
    gap: 5px;
  }
  .role {
    font-size: 11.5px;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
  .name {
    font-weight: 600;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const AgentLinkButton = styled.button`
  padding: 0;
  font: inherit;
  font-weight: 600;
  border: none;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.text.primary};
  background: transparent;
  text-decoration: underline;
  text-decoration-color: ${({ theme }) => theme.colors.text.tertiary};
  text-underline-offset: 2px;

  &:hover {
    text-decoration-color: currentColor;
  }
`
