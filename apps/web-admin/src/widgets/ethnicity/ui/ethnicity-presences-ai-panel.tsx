/**
 * 민족 상세 — AI로 기원·거주지·이동·정착 채우기.
 *
 * AI 초안은 위 지도에 점선·옅게 미리 보이고(onDraftFeaturesChange), 고른 것만 저장한다.
 * 이미 같은 기록이 있으면 기본으로 고르지 않는다. 언어 계통·이후는 비어 있을 때만 기본으로 채운다.
 * 상세 안에 놓이므로 카드로 감싸지 않는다 — 위아래 가는 선만.
 */
import { useEffect, useMemo, useState } from 'react'

import { FiRefreshCw, FiX, FiZap } from 'react-icons/fi'
import styled from 'styled-components'

import { type Ethnicity, ethnicityApi } from '@/shared/api/ethnicity'
import {
  draftEthnicityPresencesWithAi,
  type EthnicityPresencesAssistResponse,
} from '@/shared/api/ethnicity-ai-assist'
import { getSavedPreferredAiModel } from '@/shared/ui/ai-form-assist-bar/ai-model-preference'

import {
  type EthnicityMapFeature,
  formatYearRange,
  MAP_LAYER_COLOR,
  PRESENCE_KIND_LABEL,
  presenceToFeature,
} from '../model/ethnicity-map-model'
import { readableErrorMessage } from '../model/readable-error'
import { GhostButton, SolidButton } from './ethnicity.styles'

export const draftFeatureId = (index: number) => `draft:${index}`


interface EthnicityPresencesAiPanelProps {
  ethnicity: Pick<Ethnicity, 'id' | 'name' | 'languageFamily' | 'legacyNote'>
  selectedFeatureId: string | null
  onSelectFeature: (featureId: string) => void
  /** 지도 미리보기 — 고른 초안만 */
  onDraftFeaturesChange: (features: EthnicityMapFeature[]) => void
  onClose: () => void
  /** 저장 뒤 — 기록·민족 목록을 새로 받는다 */
  onSaved: () => void
}

export function EthnicityPresencesAiPanel({
  ethnicity,
  selectedFeatureId,
  onSelectFeature,
  onDraftFeaturesChange,
  onClose,
  onSaved,
}: EthnicityPresencesAiPanelProps) {
  const [result, setResult] = useState<EthnicityPresencesAssistResponse | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [requestNonce, setRequestNonce] = useState(0)
  const [checked, setChecked] = useState<Set<number>>(new Set())
  const [applyLanguage, setApplyLanguage] = useState(false)
  const [applyLegacy, setApplyLegacy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveMessage, setSaveMessage] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setLoadError(null)
    setSaveMessage(null)
    draftEthnicityPresencesWithAi({ ethnicityId: ethnicity.id, preferredModel: getSavedPreferredAiModel() })
      .then((response) => {
        if (cancelled) return
        setResult(response)
        setChecked(
          new Set(
            response.presences
              .map((presence, index) => ({ presence, index }))
              .filter(({ presence }) => !presence.alreadyRecorded)
              .map(({ index }) => index),
          ),
        )
        setApplyLanguage(Boolean(response.languageFamily) && !ethnicity.languageFamily?.trim())
        setApplyLegacy(Boolean(response.legacyNote) && !ethnicity.legacyNote?.trim())
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(readableErrorMessage(error))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
    // 민족이 바뀌거나 '다시 찾기'일 때만 — 저장 후 languageFamily가 바뀌어도 다시 부르지 않는다
  }, [ethnicity.id, requestNonce])

  const drafts = useMemo(() => result?.presences ?? [], [result])

  // 고른 초안을 지도에 미리 보인다
  useEffect(() => {
    const features = drafts
      .map((presence, index) => (checked.has(index) ? presenceToFeature(presence, draftFeatureId(index), true) : null))
      .filter((feature): feature is EthnicityMapFeature => feature != null)
    onDraftFeaturesChange(features)
  }, [drafts, checked, onDraftFeaturesChange])

  // 닫히면 미리보기를 지운다
  useEffect(() => () => onDraftFeaturesChange([]), [onDraftFeaturesChange])

  const toggle = (index: number) =>
    setChecked((previous) => {
      const next = new Set(previous)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })

  const selectedCount = checked.size + (applyLanguage ? 1 : 0) + (applyLegacy ? 1 : 0)

  const save = async () => {
    if (!result || selectedCount === 0) return
    setSaving(true)
    setSaveMessage(null)
    try {
      const items = drafts
        .filter((_presence, index) => checked.has(index))
        .map(({ alreadyRecorded: _alreadyRecorded, ...presence }) => presence)
      if (items.length > 0) await ethnicityApi.createPresences(ethnicity.id, items)
      if (applyLanguage || applyLegacy) {
        await ethnicityApi.update(ethnicity.id, {
          ...(applyLanguage && { languageFamily: result.languageFamily }),
          ...(applyLegacy && { legacyNote: result.legacyNote }),
        })
      }
      const savedIndexes = new Set(checked)
      setResult({
        ...result,
        presences: drafts.map((presence, index) =>
          savedIndexes.has(index) ? { ...presence, alreadyRecorded: true } : presence,
        ),
      })
      setChecked(new Set())
      setApplyLanguage(false)
      setApplyLegacy(false)
      setSaveMessage(`${selectedCount}개 저장했어요`)
      onSaved()
    } catch (error) {
      setSaveMessage(`저장하지 못했어요 — ${readableErrorMessage(error)}`)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Panel aria-label="AI 기원·이동 초안" aria-busy={loading || saving}>
      <PanelHead>
        <PanelTitle>
          <FiZap size={13} aria-hidden />
          AI 기원·이동 초안
        </PanelTitle>
        {result && !loading && (
          <PanelMeta>
            {drafts.length}개{result.latencyMs ? ` · ${(result.latencyMs / 1000).toFixed(1)}초` : ''} · 고른 것은 지도에 점선으로
          </PanelMeta>
        )}
        <HeadActions>
          <GhostButton type="button" onClick={() => setRequestNonce((value) => value + 1)} disabled={loading || saving}>
            <FiRefreshCw size={12} aria-hidden />
            다시 만들기
          </GhostButton>
          <IconButton type="button" aria-label="AI 기원·이동 초안 닫기" onClick={onClose}>
            <FiX size={14} />
          </IconButton>
        </HeadActions>
      </PanelHead>

      {loading ? (
        <StatusLine role="status">{ethnicity.name}의 기원지·거주지·이동을 정리하는 중… (5~20초)</StatusLine>
      ) : loadError || result?.errorDetail ? (
        <ErrorLine role="alert">초안을 만들지 못했어요 — {loadError ?? result?.errorDetail}</ErrorLine>
      ) : !result || (drafts.length === 0 && !result.languageFamily && !result.legacyNote) ? (
        <StatusLine>AI가 확실한 기록을 찾지 못했어요.</StatusLine>
      ) : (
        <>
          {(result.languageFamily || result.legacyNote) && (
            <Rows>
              {result.languageFamily && (
                <Row>
                  <RowMain>
                    <Check
                      type="checkbox"
                      checked={applyLanguage}
                      disabled={saving}
                      onChange={() => setApplyLanguage((value) => !value)}
                      aria-label="언어 계통 채우기"
                    />
                    <Tag>언어 계통</Tag>
                    <Name>{result.languageFamily}</Name>
                    {ethnicity.languageFamily?.trim() && <Muted>지금: {ethnicity.languageFamily}</Muted>}
                  </RowMain>
                </Row>
              )}
              {result.legacyNote && (
                <Row>
                  <RowMain>
                    <Check
                      type="checkbox"
                      checked={applyLegacy}
                      disabled={saving}
                      onChange={() => setApplyLegacy((value) => !value)}
                      aria-label="이후 채우기"
                    />
                    <Tag>이후</Tag>
                  </RowMain>
                  <Evidence>{result.legacyNote}</Evidence>
                </Row>
              )}
            </Rows>
          )}
          <Rows aria-label="기원·이동 초안">
            {drafts.map((presence, index) => {
              const featureId = draftFeatureId(index)
              const period = formatYearRange(presence.startYear, presence.endYear)
              return (
                <Row key={featureId} $selected={selectedFeatureId === featureId}>
                  <RowMain>
                    <Check
                      type="checkbox"
                      checked={checked.has(index)}
                      disabled={saving}
                      onChange={() => toggle(index)}
                      aria-label={`${presence.regionLabel} 저장`}
                    />
                    <KindTag $color={MAP_LAYER_COLOR[presence.kind]}>{PRESENCE_KIND_LABEL[presence.kind]}</KindTag>
                    {period && <Period>{period}</Period>}
                    <NameButton type="button" onClick={() => onSelectFeature(featureId)}>
                      {presence.regionLabel}
                    </NameButton>
                    {presence.alreadyRecorded && <Muted>이미 있음</Muted>}
                  </RowMain>
                  {presence.note && <Evidence>{presence.note}</Evidence>}
                </Row>
              )
            })}
          </Rows>
          <Footer>
            {saveMessage && <ReportLine role="status">{saveMessage}</ReportLine>}
            <SolidButton type="button" onClick={() => void save()} disabled={selectedCount === 0 || saving}>
              {saving ? '저장 중…' : `고른 ${selectedCount}개 저장`}
            </SolidButton>
          </Footer>
        </>
      )}
    </Panel>
  )
}

const Panel = styled.section`
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 0;
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
`

const PanelHead = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
`

const PanelTitle = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const PanelMeta = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-variant-numeric: tabular-nums;
`

const HeadActions = styled.div`
  display: inline-flex;
  gap: 6px;
  margin-left: auto;
`

const IconButton = styled.button`
  display: inline-flex;
  align-items: center;
  height: 30px;
  padding: 0 6px;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;
`

const StatusLine = styled.p`
  margin: 0;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const ErrorLine = styled(StatusLine)`
  color: ${({ theme }) => theme.colors.error};
`

const Rows = styled.ul`
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
`

const Row = styled.li<{ $selected?: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 2px 4px;
  border-radius: 6px;
  background: ${({ theme, $selected }) =>
    $selected ? (theme.mode === 'dark' ? 'rgba(255,255,255,0.05)' : '#f5f5f5') : 'transparent'};
`

const RowMain = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  min-height: 24px;
`

const Check = styled.input`
  width: 15px;
  height: 15px;
  margin: 0;
  accent-color: ${({ theme }) => theme.colors.primary};
`

const Tag = styled.span`
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const KindTag = styled.span<{ $color: string }>`
  font-size: 11.5px;
  font-weight: 700;
  color: ${({ $color }) => $color};
`

const Name = styled.span`
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
`

const NameButton = styled.button`
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  font-size: 13.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  cursor: pointer;

  &:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`

const Period = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-variant-numeric: tabular-nums;
`

const Muted = styled.span`
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const Evidence = styled.span`
  max-width: 72ch;
  padding-left: 23px;
  font-size: 12px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const Footer = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  flex-wrap: wrap;
`

const ReportLine = styled.span`
  margin-right: auto;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
`
