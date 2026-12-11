/**
 * 민족 상세 화면 — `/ethnicity?ethnicityId=`. 아틀라스 배치.
 *
 * 왼쪽(넓은 화면에서 고정): 지도(기원지·거주지·이동·정착·세운 나라) + 층 켜고 끄기 + 연대 막대(재생).
 * 오른쪽(스크롤): 개요(언어 계통·이후·하위 민족·설명) / 기원·이동 연대표(AI 초안) / 세운·관련 나라(AI 찾기).
 * 연대표·나라를 누르면 지도에서 강조된다. 카드 안 카드 없이 구역은 가는 선으로만 나눈다.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FiArrowLeft, FiEdit2, FiPause, FiPlay, FiPlus, FiTrash2, FiX, FiZap } from 'react-icons/fi'
import { Link } from 'react-router-dom'
import styled from 'styled-components'

import {
  type Ethnicity,
  type EthnicityLinkedCountry,
  type EthnicityPresence,
  type EthnicityPresenceInput,
  ethnicityApi,
} from '@/shared/api/ethnicity'
import { pathKeys } from '@/shared/router'
import { confirm } from '@/shared/ui/confirm-dialog'
import { notify } from '@/shared/ui/toast'

import {
  buildEthnicityMapFeatures,
  type EthnicityMapFeature,
  type EthnicityMapLayer,
  formatSignedYear,
  formatYearRange,
  MAP_LAYER_COLOR,
  MAP_LAYER_LABEL,
  PRESENCE_KIND_LABEL,
  yearBoundsOf,
} from '../model/ethnicity-map-model'
import { lineageOf } from '../model/ethnicity-tree'
import { EthnicityCountriesAiPanel } from './ethnicity-countries-ai-panel'
import { EthnicityMap, type EthnicityMapStyle } from './ethnicity-map'
import { EthnicityPresenceFormModal } from './ethnicity-presence-form-modal'
import { EthnicityPresencesAiPanel } from './ethnicity-presences-ai-panel'
import { DangerGhostButton, GhostButton, SelectInput, SolidButton } from './ethnicity.styles'

const LAYERS: EthnicityMapLayer[] = ['ORIGIN', 'HOMELAND', 'MIGRATION', 'SETTLEMENT', 'COUNTRY']
/** 재생 — 전 시기를 이만큼 걸음으로 */
const PLAY_STEPS = 120
const PLAY_INTERVAL_MS = 90

export const ethnicityLinksKey = (ethnicityId: string) => ['ethnicity-links', ethnicityId] as const
export const ethnicityPresencesKey = (ethnicityId: string) => ['ethnicity-presences', ethnicityId] as const

type PresenceModalState = { mode: 'closed' } | { mode: 'create' } | { mode: 'edit'; presence: EthnicityPresence }

const ENTITY_KIND_TAG: Record<string, string> = {
  PEOPLE: '이동기 집단',
  REGIME: '정권',
  PERIOD: '시대',
}

interface EthnicityDetailViewProps {
  ethnicity: Ethnicity
  list: Ethnicity[]
  onBack: () => void
  onSelect: (ethnicityId: string) => void
  onEdit: () => void
  onAddChild: () => void
  onDelete: () => void
  deleting: boolean
}

export function EthnicityDetailView({
  ethnicity,
  list,
  onBack,
  onSelect,
  onEdit,
  onAddChild,
  onDelete,
  deleting,
}: EthnicityDetailViewProps) {
  const queryClient = useQueryClient()
  const [selectedFeatureId, setSelectedFeatureId] = useState<string | null>(null)
  const [visibleLayers, setVisibleLayers] = useState<Set<EthnicityMapLayer>>(new Set(LAYERS))
  const [mapStyle, setMapStyle] = useState<EthnicityMapStyle>('ancient')
  const [year, setYear] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const [draftFeatures, setDraftFeatures] = useState<EthnicityMapFeature[]>([])
  const [presenceAiOpen, setPresenceAiOpen] = useState(false)
  const [countryAiOpen, setCountryAiOpen] = useState(false)
  const [presenceModal, setPresenceModal] = useState<PresenceModalState>({ mode: 'closed' })

  const { data: links, isLoading: linksLoading } = useQuery({
    queryKey: ethnicityLinksKey(ethnicity.id),
    queryFn: () => ethnicityApi.getLinks(ethnicity.id),
  })
  const { data: presences = [], isLoading: presencesLoading } = useQuery({
    queryKey: ethnicityPresencesKey(ethnicity.id),
    queryFn: () => ethnicityApi.getPresences(ethnicity.id),
  })

  const refreshAll = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ethnicityLinksKey(ethnicity.id) })
    void queryClient.invalidateQueries({ queryKey: ethnicityPresencesKey(ethnicity.id) })
    void queryClient.invalidateQueries({ queryKey: ['ethnicities'] })
  }, [queryClient, ethnicity.id])

  const historicalCountries = useMemo(() => links?.historicalCountries ?? [], [links])
  const modernCountries = links?.countries ?? []

  const baseFeatures = useMemo(
    () => buildEthnicityMapFeatures(presences, historicalCountries),
    [presences, historicalCountries],
  )
  const mapFeatures = useMemo(
    () => [...baseFeatures, ...draftFeatures].filter((feature) => visibleLayers.has(feature.layer)),
    [baseFeatures, draftFeatures, visibleLayers],
  )
  const yearBounds = useMemo(() => yearBoundsOf([...baseFeatures, ...draftFeatures]), [baseFeatures, draftFeatures])
  const layerCounts = useMemo(() => {
    const counts = new Map<EthnicityMapLayer, number>()
    ;[...baseFeatures, ...draftFeatures].forEach((feature) =>
      counts.set(feature.layer, (counts.get(feature.layer) ?? 0) + 1),
    )
    return counts
  }, [baseFeatures, draftFeatures])

  // 재생 — 처음부터 끝까지 연도를 넘기고 끝에서 멈춘다
  useEffect(() => {
    if (!playing || !yearBounds) return
    const step = Math.max(1, Math.round((yearBounds.max - yearBounds.min) / PLAY_STEPS))
    const timer = window.setInterval(() => {
      setYear((current) => {
        const next = (current ?? yearBounds.min) + step
        if (next >= yearBounds.max) {
          setPlaying(false)
          return yearBounds.max
        }
        return next
      })
    }, PLAY_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [playing, yearBounds])

  const togglePlay = () => {
    if (!yearBounds) return
    if (playing) {
      setPlaying(false)
      return
    }
    if (year == null || year >= yearBounds.max) setYear(yearBounds.min)
    setPlaying(true)
  }

  const savePresence = useMutation({
    mutationFn: async (input: EthnicityPresenceInput) => {
      if (presenceModal.mode === 'edit') await ethnicityApi.updatePresence(presenceModal.presence.id, input)
      else await ethnicityApi.createPresences(ethnicity.id, [input])
    },
    onSuccess: () => {
      notify.success(presenceModal.mode === 'edit' ? '기록을 고쳤습니다' : '기록을 더했습니다')
      setPresenceModal({ mode: 'closed' })
      refreshAll()
    },
  })

  const removePresence = useMutation({
    mutationFn: (presenceId: string) => ethnicityApi.deletePresence(presenceId),
    onSuccess: refreshAll,
    onError: () => notify.error('기록을 지우지 못했습니다'),
  })

  const disconnect = useMutation({
    mutationFn: (target: { kind: 'historical' | 'modern'; id: string }) =>
      ethnicityApi.disconnectLinks(
        ethnicity.id,
        target.kind === 'historical' ? { historicalCountryIds: [target.id] } : { countryIds: [target.id] },
      ),
    onSuccess: refreshAll,
    onError: () => notify.error('연결을 끊지 못했습니다'),
  })

  const handleDeletePresence = async (presence: EthnicityPresence) => {
    const ok = await confirm({
      title: '기록 지우기',
      message: `'${presence.regionLabel}' ${PRESENCE_KIND_LABEL[presence.kind]} 기록을 지웁니다.`,
      danger: true,
    })
    if (ok) removePresence.mutate(presence.id)
  }

  const focusFeature = (featureId: string, startYear: number | null) => {
    setSelectedFeatureId(featureId)
    if (year != null && startYear != null) {
      setPlaying(false)
      setYear(startYear)
    }
  }

  const toggleLayer = (layer: EthnicityMapLayer) =>
    setVisibleLayers((previous) => {
      const next = new Set(previous)
      if (next.has(layer)) next.delete(layer)
      else next.add(layer)
      return next
    })

  const lineage = lineageOf(list, ethnicity.id)
  const children = list
    .filter((item) => item.parentId === ethnicity.id)
    .sort((left, right) => left.name.localeCompare(right.name, 'ko'))
  const languagePath = (ethnicity.languageFamily ?? '')
    .split('›')
    .map((part) => part.trim())
    .filter(Boolean)
  const overviewEmpty = languagePath.length === 0 && !ethnicity.legacyNote && children.length === 0 && !ethnicity.description

  const renderCountries = (kind: 'historical' | 'modern', countries: EthnicityLinkedCountry[]) =>
    countries.length === 0 ? null : (
      <CountryGroup>
        <CountryGroupLabel>{kind === 'historical' ? '역사 국가' : '현대 국가'}</CountryGroupLabel>
        <CountryList>
          {countries.map((country) => {
            const featureId = `country:${country.id}`
            const onMap = kind === 'historical' && country.latitude != null
            return (
              <CountryRow key={country.id} $selected={selectedFeatureId === featureId}>
                <CountryDot $color={onMap ? MAP_LAYER_COLOR.COUNTRY : 'transparent'} aria-hidden />
                <CountryAnchor to={pathKeys.countryDetail(country.id)}>{country.name}</CountryAnchor>
                {country.entityKind && ENTITY_KIND_TAG[country.entityKind] && (
                  <KindNote>{ENTITY_KIND_TAG[country.entityKind]}</KindNote>
                )}
                <Period>{country.periodLabel ?? ''}</Period>
                <RowTools>
                  {onMap && (
                    <TinyButton
                      type="button"
                      onClick={() => focusFeature(featureId, country.startYear ?? null)}
                      aria-label={`${country.name} 지도에서 보기`}
                    >
                      지도
                    </TinyButton>
                  )}
                  <IconButton
                    type="button"
                    aria-label={`${country.name} 연결 끊기`}
                    title="연결 끊기"
                    disabled={disconnect.isPending}
                    onClick={() => disconnect.mutate({ kind, id: country.id })}
                  >
                    <FiX size={13} />
                  </IconButton>
                </RowTools>
              </CountryRow>
            )
          })}
        </CountryList>
      </CountryGroup>
    )

  return (
    <View aria-label={`${ethnicity.name} 상세`}>
      <Header>
        <BackButton type="button" onClick={onBack}>
          <FiArrowLeft size={14} aria-hidden /> 민족 목록
        </BackButton>
        <HeaderMain>
          {lineage.length > 1 && (
            <Lineage aria-label="계보">
              {lineage.map((item, index) => (
                <span key={item.id}>
                  {index > 0 && <LineageSep aria-hidden>›</LineageSep>}
                  {item.id === ethnicity.id ? (
                    <LineageCurrent>{item.name}</LineageCurrent>
                  ) : (
                    <LineageLink type="button" onClick={() => onSelect(item.id)}>
                      {item.name}
                    </LineageLink>
                  )}
                </span>
              ))}
            </Lineage>
          )}
          <TitleLine>
            <Title>{ethnicity.name}</Title>
            {ethnicity.nameLocal && <TitleLocal>{ethnicity.nameLocal}</TitleLocal>}
          </TitleLine>
        </HeaderMain>
        <HeaderActions>
          <GhostButton type="button" onClick={onAddChild}>
            <FiPlus size={13} aria-hidden /> 하위 민족
          </GhostButton>
          <GhostButton type="button" onClick={onEdit}>
            <FiEdit2 size={13} aria-hidden /> 고치기
          </GhostButton>
          <DangerGhostButton type="button" onClick={onDelete} disabled={deleting}>
            <FiTrash2 size={13} aria-hidden /> 지우기
          </DangerGhostButton>
        </HeaderActions>
      </Header>

      <Atlas>
        <MapColumn aria-label="지도">
          <MapToolbar>
            <LayerToggles role="group" aria-label="지도 층">
              {LAYERS.map((layer) => (
                <LayerToggle
                  key={layer}
                  type="button"
                  aria-pressed={visibleLayers.has(layer)}
                  onClick={() => toggleLayer(layer)}
                  $on={visibleLayers.has(layer)}
                  $empty={(layerCounts.get(layer) ?? 0) === 0}
                >
                  <Swatch $color={MAP_LAYER_COLOR[layer]} $line={layer === 'MIGRATION'} aria-hidden />
                  {MAP_LAYER_LABEL[layer]}
                  <LayerCount>{layerCounts.get(layer) ?? 0}</LayerCount>
                </LayerToggle>
              ))}
            </LayerToggles>
            <SelectInput
              value={mapStyle}
              onChange={(event) => setMapStyle(event.target.value as EthnicityMapStyle)}
              aria-label="지도 모양"
              style={{ width: 'auto', height: 28, padding: '0 8px', fontSize: 12 }}
            >
              <option value="ancient">옛 지도</option>
              <option value="modern">현대 지도</option>
              <option value="satellite">위성</option>
            </SelectInput>
          </MapToolbar>

          <MapStage>
            <EthnicityMap
              features={mapFeatures}
              year={year}
              selectedId={selectedFeatureId}
              onSelectFeature={setSelectedFeatureId}
              mapStyle={mapStyle}
              height="100%"
            />
            {year != null && (
              <YearBadge aria-hidden>
                {formatSignedYear(year)}
                <small>년</small>
              </YearBadge>
            )}
            {mapFeatures.length === 0 && !presencesLoading && !linksLoading && (
              <MapEmpty>
                <strong>지도에 그릴 기록이 없어요</strong>
                <span>오른쪽 &lsquo;AI로 기원·이동 채우기&rsquo;로 시작해 보세요.</span>
              </MapEmpty>
            )}
          </MapStage>

          {yearBounds && (
            <YearBar>
              <PlayButton
                type="button"
                onClick={togglePlay}
                aria-label={playing ? '멈추기' : '시기 재생'}
                title={playing ? '멈추기' : '처음부터 재생'}
              >
                {playing ? <FiPause size={13} /> : <FiPlay size={13} />}
              </PlayButton>
              <YearEdge>{formatSignedYear(yearBounds.min)}</YearEdge>
              <YearRange
                type="range"
                min={yearBounds.min}
                max={yearBounds.max}
                step={1}
                value={year ?? yearBounds.max}
                onChange={(event) => {
                  setPlaying(false)
                  setYear(Number(event.target.value))
                }}
                aria-label="연도"
                aria-valuetext={year == null ? '전 시기' : `${formatSignedYear(year)}년`}
              />
              <YearEdge>{formatSignedYear(yearBounds.max)}</YearEdge>
              <AllPeriodsButton
                type="button"
                aria-pressed={year == null}
                onClick={() => {
                  setPlaying(false)
                  setYear(null)
                }}
              >
                전 시기
              </AllPeriodsButton>
            </YearBar>
          )}
        </MapColumn>

        <InfoColumn>
          <Section aria-labelledby="ethnicity-overview">
            <SectionTitle id="ethnicity-overview">개요</SectionTitle>
            {overviewEmpty ? (
              <Muted>아직 정보가 없어요 — &lsquo;고치기&rsquo;의 AI 초안이나 아래 &lsquo;AI로 기원·이동 채우기&rsquo;로 채울 수 있어요.</Muted>
            ) : (
              <>
                {languagePath.length > 0 && (
                  <Fact>
                    <FactLabel>언어</FactLabel>
                    <LanguagePath>
                      {languagePath.map((part, index) => (
                        <span key={part}>
                          {index > 0 && <LineageSep aria-hidden>›</LineageSep>}
                          <LanguagePart $leaf={index === languagePath.length - 1}>{part}</LanguagePart>
                        </span>
                      ))}
                    </LanguagePath>
                  </Fact>
                )}
                {ethnicity.description && <Prose>{ethnicity.description}</Prose>}
                {ethnicity.legacyNote && (
                  <Fact>
                    <FactLabel>이후</FactLabel>
                    <FactText>{ethnicity.legacyNote}</FactText>
                  </Fact>
                )}
                {children.length > 0 && (
                  <Fact>
                    <FactLabel>하위 민족</FactLabel>
                    <ChipRow>
                      {children.map((child) => (
                        <Chip key={child.id} type="button" onClick={() => onSelect(child.id)}>
                          {child.name}
                        </Chip>
                      ))}
                    </ChipRow>
                  </Fact>
                )}
              </>
            )}
          </Section>

          <Section aria-labelledby="ethnicity-presences">
            <SectionHead>
              <SectionTitle id="ethnicity-presences">
                기원·이동 <SectionCount>{presences.length}</SectionCount>
              </SectionTitle>
              <SectionActions>
                {presences.length > 0 && (
                  <GhostButton
                    type="button"
                    aria-expanded={presenceAiOpen}
                    onClick={() => setPresenceAiOpen((open) => !open)}
                  >
                    <FiZap size={13} aria-hidden /> AI로 채우기
                  </GhostButton>
                )}
                <GhostButton type="button" onClick={() => setPresenceModal({ mode: 'create' })}>
                  <FiPlus size={13} aria-hidden /> 기록
                </GhostButton>
              </SectionActions>
            </SectionHead>

            {presenceAiOpen && (
              <EthnicityPresencesAiPanel
                ethnicity={ethnicity}
                selectedFeatureId={selectedFeatureId}
                onSelectFeature={setSelectedFeatureId}
                onDraftFeaturesChange={setDraftFeatures}
                onClose={() => setPresenceAiOpen(false)}
                onSaved={refreshAll}
              />
            )}

            {presencesLoading ? (
              <Muted>불러오는 중…</Muted>
            ) : presences.length === 0 ? (
              !presenceAiOpen && (
                <EmptyCallout>
                  <EmptyText>
                    어디서 왔고, 어디에 살았고, 언제 어디로 옮겨 어디에 정착했는지 — AI가 초안을 만들면 지도에서 확인하고
                    고른 것만 저장해요.
                  </EmptyText>
                  <SolidButton type="button" onClick={() => setPresenceAiOpen(true)}>
                    <FiZap size={13} aria-hidden /> AI로 기원·이동 채우기
                  </SolidButton>
                </EmptyCallout>
              )
            ) : (
              <Timeline aria-label="기원·이동 연대표">
                {presences.map((presence) => {
                  const period = formatYearRange(presence.startYear, presence.endYear)
                  return (
                    <TimelineItem key={presence.id} $selected={selectedFeatureId === presence.id}>
                      <TimelineDot $color={MAP_LAYER_COLOR[presence.kind]} $line={presence.kind === 'MIGRATION'} aria-hidden />
                      <TimelineBody>
                        <TimelineMeta>
                          <KindTag $color={MAP_LAYER_COLOR[presence.kind]}>{PRESENCE_KIND_LABEL[presence.kind]}</KindTag>
                          <TimelineYear>{period ?? '시기 모름'}</TimelineYear>
                          <RowTools>
                            <TinyButton type="button" onClick={() => setPresenceModal({ mode: 'edit', presence })}>
                              고치기
                            </TinyButton>
                            <IconButton
                              type="button"
                              aria-label={`${presence.regionLabel} 기록 지우기`}
                              title="지우기"
                              disabled={removePresence.isPending}
                              onClick={() => void handleDeletePresence(presence)}
                            >
                              <FiX size={13} />
                            </IconButton>
                          </RowTools>
                        </TimelineMeta>
                        <RegionButton type="button" onClick={() => focusFeature(presence.id, presence.startYear)}>
                          {presence.regionLabel}
                        </RegionButton>
                        {presence.note && <Note>{presence.note}</Note>}
                      </TimelineBody>
                    </TimelineItem>
                  )
                })}
              </Timeline>
            )}
          </Section>

          <Section aria-labelledby="ethnicity-countries">
            <SectionHead>
              <SectionTitle id="ethnicity-countries">
                세운·관련 나라 <SectionCount>{historicalCountries.length + modernCountries.length}</SectionCount>
              </SectionTitle>
              <SectionActions>
                <GhostButton type="button" aria-expanded={countryAiOpen} onClick={() => setCountryAiOpen((open) => !open)}>
                  <FiZap size={13} aria-hidden /> AI로 찾기
                </GhostButton>
              </SectionActions>
            </SectionHead>
            {countryAiOpen && (
              <EthnicityCountriesAiPanel
                ethnicityId={ethnicity.id}
                ethnicityName={ethnicity.name}
                onClose={() => setCountryAiOpen(false)}
                onApplied={refreshAll}
              />
            )}
            {linksLoading ? (
              <Muted>불러오는 중…</Muted>
            ) : historicalCountries.length + modernCountries.length === 0 ? (
              <Muted>이어진 나라가 없어요 — &lsquo;AI로 찾기&rsquo;로 세운 나라를 찾아 이을 수 있어요.</Muted>
            ) : (
              <>
                {renderCountries('historical', historicalCountries)}
                {renderCountries('modern', modernCountries)}
              </>
            )}
          </Section>
        </InfoColumn>
      </Atlas>

      <EthnicityPresenceFormModal
        isOpen={presenceModal.mode !== 'closed'}
        editing={presenceModal.mode === 'edit' ? presenceModal.presence : null}
        contextFeatures={baseFeatures}
        isSaving={savePresence.isPending}
        onClose={() => setPresenceModal({ mode: 'closed' })}
        onSubmit={async (input) => {
          await savePresence.mutateAsync(input)
        }}
      />
    </View>
  )
}

const WIDE = '@media (min-width: 1180px)'

const View = styled.article`
  display: flex;
  flex-direction: column;
  width: 100%;
`

const Header = styled.header`
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 16px;
  padding: 14px 24px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};

  @media (max-width: 760px) {
    grid-template-columns: 1fr;
  }
`

const BackButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 10px 0 4px;
  border: none;
  background: transparent;
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const HeaderMain = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
`

const TitleLine = styled.div`
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex-wrap: wrap;
`

const Title = styled.h1`
  margin: 0;
  font-size: 22px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: ${({ theme }) => theme.colors.text.primary};
`

const TitleLocal = styled.span`
  font-size: 14px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const HeaderActions = styled.div`
  display: flex;
  gap: 8px;
`

const Lineage = styled.nav`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const LineageSep = styled.span`
  margin: 0 6px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const LineageLink = styled.button`
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`

const LineageCurrent = styled.span`
  color: ${({ theme }) => theme.colors.text.secondary};
`

const Atlas = styled.div`
  display: flex;
  flex-direction: column;

  ${WIDE} {
    display: grid;
    grid-template-columns: minmax(0, 1.55fr) minmax(380px, 1fr);
    align-items: start;
  }
`

const MapColumn = styled.section`
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px 24px;

  ${WIDE} {
    position: sticky;
    top: 0;
    height: calc(100vh - 72px);
    padding-right: 12px;
  }
`

const MapToolbar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
`

const LayerToggles = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

const LayerToggle = styled.button<{ $on: boolean; $empty: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px;
  border: 1px solid ${({ theme, $on }) => ($on ? theme.colors.border.medium : theme.colors.border.light)};
  border-radius: 999px;
  background: transparent;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme, $on }) => ($on ? theme.colors.text.primary : theme.colors.text.tertiary)};
  opacity: ${({ $on, $empty }) => ($empty ? 0.4 : $on ? 1 : 0.55)};
  cursor: pointer;
`

const Swatch = styled.span<{ $color: string; $line: boolean }>`
  display: inline-block;
  width: ${({ $line }) => ($line ? '14px' : '9px')};
  height: ${({ $line }) => ($line ? '3px' : '9px')};
  border-radius: ${({ $line }) => ($line ? '2px' : '50%')};
  background: ${({ $color }) => $color};
`

const LayerCount = styled.span`
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-variant-numeric: tabular-nums;
`

const MapStage = styled.div`
  position: relative;
  height: 420px;

  ${WIDE} {
    flex: 1;
    min-height: 360px;
    height: auto;
  }
`

const YearBadge = styled.div`
  position: absolute;
  top: 12px;
  right: 12px;
  z-index: 500;
  padding: 6px 12px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 8px;
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(20,20,20,0.82)' : 'rgba(255,255,255,0.88)')};
  font-size: 20px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: ${({ theme }) => theme.colors.text.primary};
  font-variant-numeric: tabular-nums;
  pointer-events: none;

  small {
    margin-left: 2px;
    font-size: 12px;
    font-weight: 600;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

const MapEmpty = styled.div`
  position: absolute;
  left: 50%;
  bottom: 20px;
  z-index: 500;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 10px 16px;
  transform: translateX(-50%);
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 8px;
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(20,20,20,0.86)' : 'rgba(255,255,255,0.92)')};
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
  text-align: center;

  strong {
    font-size: 13px;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const YearBar = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
`

const PlayButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 30px;
  height: 30px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 50%;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  cursor: pointer;

  &:hover {
    border-color: ${({ theme }) => theme.colors.border.medium};
  }
`

const YearEdge = styled.span`
  flex-shrink: 0;
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-variant-numeric: tabular-nums;
`

const YearRange = styled.input`
  flex: 1;
  min-width: 80px;
  accent-color: ${({ theme }) => theme.colors.text.primary};
`

const AllPeriodsButton = styled.button`
  flex-shrink: 0;
  height: 26px;
  padding: 0 10px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 999px;
  background: ${({ theme }) => (theme.mode === 'dark' ? 'transparent' : 'transparent')};
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;

  &[aria-pressed='true'] {
    border-color: ${({ theme }) => theme.colors.text.primary};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const InfoColumn = styled.div`
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 0 24px 48px;

  ${WIDE} {
    padding: 4px 24px 48px 12px;
  }
`

const Section = styled.section`
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px 0 20px;

  & + & {
    border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  }
`

const SectionHead = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
`

const SectionTitle = styled.h2`
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const SectionCount = styled.span`
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-variant-numeric: tabular-nums;
`

const SectionActions = styled.div`
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
`

const Fact = styled.div`
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr);
  gap: 12px;
  align-items: baseline;
`

const FactLabel = styled.span`
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const FactText = styled.p`
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const LanguagePath = styled.span`
  font-size: 12.5px;
  line-height: 1.6;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const LanguagePart = styled.span<{ $leaf: boolean }>`
  font-weight: ${({ $leaf }) => ($leaf ? 700 : 400)};
  color: ${({ theme, $leaf }) => ($leaf ? theme.colors.text.primary : theme.colors.text.secondary)};
`

const Prose = styled.p`
  margin: 0;
  font-size: 13.5px;
  line-height: 1.7;
  color: ${({ theme }) => theme.colors.text.primary};
  white-space: pre-line;
`

const Muted = styled.span`
  font-size: 12.5px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const ChipRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

const Chip = styled.button`
  height: 26px;
  padding: 0 10px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 999px;
  background: transparent;
  font: inherit;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.primary};
  cursor: pointer;

  &:hover {
    border-color: ${({ theme }) => theme.colors.border.medium};
  }
`

const EmptyCallout = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
  padding: 16px;
  border: 1px dashed ${({ theme }) => theme.colors.border.medium};
  border-radius: 8px;
`

const EmptyText = styled.p`
  margin: 0;
  font-size: 12.5px;
  line-height: 1.6;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const Timeline = styled.ol`
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
`

const RowTools = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
  opacity: 0;
  transition: opacity 0.12s;
`

const TimelineItem = styled.li<{ $selected: boolean }>`
  display: grid;
  grid-template-columns: 14px minmax(0, 1fr);
  gap: 10px;
  padding: 10px 8px;
  border-radius: 8px;
  background: ${({ theme, $selected }) =>
    $selected ? (theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : '#f3f3f3') : 'transparent'};

  &:hover ${RowTools}, &:focus-within ${RowTools} {
    opacity: 1;
  }
`

const TimelineDot = styled.span<{ $color: string; $line: boolean }>`
  width: ${({ $line }) => ($line ? '12px' : '9px')};
  height: ${({ $line }) => ($line ? '3px' : '9px')};
  margin-top: ${({ $line }) => ($line ? '8px' : '5px')};
  border-radius: ${({ $line }) => ($line ? '2px' : '50%')};
  background: ${({ $color }) => $color};
`

const TimelineBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
`

const TimelineMeta = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 22px;
`

const KindTag = styled.span<{ $color: string }>`
  font-size: 11px;
  font-weight: 700;
  color: ${({ $color }) => $color};
`

const TimelineYear = styled.span`
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-variant-numeric: tabular-nums;
`

const RegionButton = styled.button`
  align-self: flex-start;
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  text-align: left;
  color: ${({ theme }) => theme.colors.text.primary};
  cursor: pointer;

  &:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`

const Note = styled.span`
  font-size: 12.5px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const CountryGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
`

const CountryGroupLabel = styled.span`
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const CountryList = styled.ul`
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
`

const CountryRow = styled.li<{ $selected: boolean }>`
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 34px;
  padding: 0 8px;
  border-radius: 6px;
  background: ${({ theme, $selected }) =>
    $selected ? (theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : '#f3f3f3') : 'transparent'};

  &:hover ${RowTools}, &:focus-within ${RowTools} {
    opacity: 1;
  }
`

const CountryDot = styled.span<{ $color: string }>`
  flex-shrink: 0;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${({ $color }) => $color};
`

const CountryAnchor = styled(Link)`
  font-size: 13.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  text-decoration: none;

  &:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`

const KindNote = styled.span`
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const Period = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-variant-numeric: tabular-nums;
`

const TinyButton = styled.button`
  height: 22px;
  padding: 0 7px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 5px;
  background: transparent;
  font: inherit;
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const IconButton = styled.button`
  display: inline-flex;
  padding: 3px;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;

  &:hover:not(:disabled) {
    color: ${({ theme }) => theme.colors.error};
  }
`
