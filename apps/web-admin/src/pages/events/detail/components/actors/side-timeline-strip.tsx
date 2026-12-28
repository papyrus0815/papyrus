/**
 * 시기별 진영 — 나라마다 한 줄, 사건 기간 위에 '언제 어느 편이었나'.
 *
 * 편을 바꾼 나라(이탈리아 1943, 루마니아 1944 …)는 한 줄 안에서 막대 색이 바뀌고 이음매에 ⇄ 표지가 선다.
 * 띠 위에 마우스를 올리면 세로 안내선이 그 시점을 읽어 준다. 편집 모드에선 줄 끝 ⇄로 편을 바꾼다.
 */
import { useMemo, useRef, useState } from 'react'
import styled from 'styled-components'
import { useQueryClient } from '@tanstack/react-query'
import { LuArrowRightLeft, LuCheck, LuChevronDown, LuHistory, LuX } from 'react-icons/lu'

import { parseCompactPoint } from '@/entities/event/model/country-participant'
import { removeSwitchedParticipant, switchParticipantSide } from '@/shared/api/event-sides'
import { confirm } from '@/shared/ui/confirm-dialog'
import { notify } from '@/shared/ui/toast'

import { type EventDetail, eventKeys } from '../../use-event-detail'
import { withSideColors } from '../side-colors'

import { type CountryRowData, countryRowKey } from './actors.lib'
import {
  buildSideTimeline,
  eventDateToValue,
  segmentTip,
  type SideTimelineInputRow,
  type SideTimelineLane,
  valueLabel,
} from './side-timeline.lib'

const LANE_PREVIEW = 10

interface Props {
  event: EventDetail
  countryRows: ReadonlyArray<CountryRowData>
  readOnly?: boolean
}

export function SideTimelineStrip({ event, countryRows, readOnly = false }: Props) {
  const queryClient = useQueryClient()
  const sides = useMemo(() => withSideColors(event.sides ?? []), [event.sides])
  const [showAll, setShowAll] = useState(false)
  const [opened, setOpened] = useState(false)
  const [hover, setHover] = useState<{ left: number; label: string } | null>(null)
  const [switching, setSwitching] = useState<string | null>(null)
  const trackRef = useRef<HTMLDivElement>(null)

  const timeline = useMemo(() => {
    const rows: SideTimelineInputRow[] = [
      ...countryRows.map((row) => ({
        key: countryRowKey(row),
        name: row.name,
        flagEmoji: row.flagEmoji,
        participantId: row.participantId,
        sideId: row.sideId,
        join: row.join,
        joinReason: row.joinReason,
        withdraw: row.withdraw,
        withdrawReason: row.withdrawReason,
      })),
      ...(event.countrySwitches ?? []).map((row) => ({
        key: row.countryId ? `m:${row.countryId}` : `h:${row.historicalCountryId}`,
        name: row.name,
        flagEmoji: row.flagEmoji ?? null,
        participantId: row.participantId,
        sideId: row.sideId,
        join: row.join,
        joinReason: row.joinReason,
        withdraw: row.withdraw,
        withdrawReason: row.withdrawReason,
        isSwitch: true,
      })),
    ]
    return buildSideTimeline({
      rows,
      sides: sides.map((side) => ({ id: side.id, name: side.name, color: side.color })),
      eventStart: eventDateToValue(event.startDate, event.startDatePrecision),
      eventEnd: eventDateToValue(event.endDate ?? null, event.endDatePrecision, true),
    })
  }, [countryRows, event.countrySwitches, event.startDate, event.startDatePrecision, event.endDate, event.endDatePrecision, sides])

  if (!timeline || sides.length < 2 || timeline.lanes.length < 2) return null
  // 시점이 하나도 없으면 막대가 다 같은 길이 — 읽는 사람에겐 진영 카드의 되풀이라 걷고,
  // 편집하는 사람에겐 '편 바꾸기' 입구로 한 줄만 접어 둔다
  if (!timeline.informative && readOnly) return null
  if (!timeline.informative && !opened) {
    return (
      <FoldedStrip
        type="button"
        onClick={() => setOpened(true)}
        title="나라별 가담·이탈 시점이 아직 없어요 — 펼쳐서 ⇄로 편을 바꾸거나, 나라 카드에서 시점을 적으세요"
      >
        <LuHistory aria-hidden />
        시기별 진영
        <FoldedHint>모두 처음부터 끝까지</FoldedHint>
        <LuChevronDown aria-hidden />
      </FoldedStrip>
    )
  }

  // 편을 바꾼 나라를 위로 — 이 띠가 답하려는 질문이 그것이다
  const lanes = [...timeline.lanes].sort((left, right) => Number(right.switched) - Number(left.switched))
  const visible = showAll ? lanes : lanes.slice(0, LANE_PREVIEW)
  const hidden = lanes.length - visible.length
  const usedSideIds = new Set(lanes.flatMap((lane) => lane.segments.map((segment) => segment.sideId)))

  const refresh = () => queryClient.invalidateQueries({ queryKey: eventKeys.detail(event.id) })

  const onTrackMove = (clientX: number) => {
    const track = trackRef.current
    if (!track) return
    const rect = track.getBoundingClientRect()
    if (rect.width <= 0) return
    const ratio = Math.min(Math.max((clientX - rect.left) / rect.width, 0), 1)
    setHover({ left: ratio * 100, label: valueLabel(timeline.start + ratio * (timeline.end - timeline.start)) })
  }

  const removeSwitch = async (lane: SideTimelineLane, participantId: string, sideName: string) => {
    const ok = await confirm({
      title: '바꾼 편 지우기',
      message: `${lane.name}의 '${sideName}' 시기를 지울까요? 앞 진영의 이탈 시점도 함께 비웁니다.`,
      confirmLabel: '지우기',
    })
    if (!ok) return
    try {
      await removeSwitchedParticipant(event.id, participantId)
      await refresh()
    } catch (error) {
      notify.error(error instanceof Error ? error.message : '바꾼 편을 지우지 못했습니다')
    }
  }

  return (
    <Strip aria-label="시기별 진영">
      <Head>
        <Title>
          <LuHistory aria-hidden />
          시기별 진영
          {timeline.switchCount > 0 && (
            <SwitchCount title={`도중에 편을 바꾼 일 ${timeline.switchCount}번`}>
              <LuArrowRightLeft aria-hidden />
              {timeline.switchCount}
            </SwitchCount>
          )}
        </Title>
        <Legend>
          {sides
            .filter((side) => usedSideIds.has(side.id))
            .map((side) => (
              <LegendItem key={side.id}>
                <Dot style={{ background: side.color }} />
                {side.name}
              </LegendItem>
            ))}
        </Legend>
      </Head>

      <Grid>
        <AxisRow $edit={!readOnly}>
          <span />
          <Axis>
            {timeline.ticks.map((tick) => (
              <Tick key={tick.value} style={{ left: `${tick.left}%` }}>
                {tick.label}
              </Tick>
            ))}
          </Axis>
          {!readOnly && <span data-edit-only />}
        </AxisRow>

        <Lanes
          onPointerMove={(pointerEvent) => onTrackMove(pointerEvent.clientX)}
          onPointerLeave={() => setHover(null)}
        >
          <GuideLayer aria-hidden $edit={!readOnly}>
            <span />
            <GuideTrack ref={trackRef}>
              {hover && (
                <Guide style={{ left: `${hover.left}%` }}>
                  <GuideLabel>{hover.label}</GuideLabel>
                </Guide>
              )}
            </GuideTrack>
            {!readOnly && <span data-edit-only />}
          </GuideLayer>

          {visible.map((lane) => {
            const current = lane.segments[lane.segments.length - 1]
            return (
              <LaneBlock key={lane.key}>
                <LaneRow $edit={!readOnly}>
                  <LaneName title={lane.name}>
                    {lane.flagEmoji && <Flag aria-hidden>{lane.flagEmoji}</Flag>}
                    <span>{lane.name}</span>
                  </LaneName>
                  <Track>
                    {lane.segments.map((segment) => (
                      <Bar
                        key={segment.participantId ?? `${segment.sideId}-${segment.from}`}
                        data-tip={segmentTip(lane, segment)}
                        style={{
                          left: `${segment.left}%`,
                          width: `${segment.width}%`,
                          ['--side' as string]: segment.color,
                        }}
                      >
                        {segment.switchedFromPrevious && (
                          <Seam aria-label="편 바꿈">
                            <LuArrowRightLeft aria-hidden />
                          </Seam>
                        )}
                        {!readOnly && segment.isSwitch && segment.participantId && (
                          <BarRemove
                            type="button"
                            data-edit-only
                            aria-label={`${lane.name} ${segment.sideName} 시기 지우기`}
                            title="바꾼 편 지우기"
                            onClick={() => removeSwitch(lane, segment.participantId!, segment.sideName)}
                          >
                            <LuX aria-hidden />
                          </BarRemove>
                        )}
                      </Bar>
                    ))}
                  </Track>
                  {!readOnly && (
                    <SwitchBtn
                      type="button"
                      data-edit-only
                      $active={switching === lane.key}
                      aria-label={`${lane.name} 편 바꾸기`}
                      title="편 바꾸기 — 이 시점부터 다른 진영으로"
                      disabled={!current.participantId}
                      onClick={() => setSwitching((value) => (value === lane.key ? null : lane.key))}
                    >
                      <LuArrowRightLeft aria-hidden />
                    </SwitchBtn>
                  )}
                </LaneRow>
                {!readOnly && switching === lane.key && current.participantId && (
                  <SwitchForm
                    laneName={lane.name}
                    currentSideId={current.sideId}
                    sides={sides}
                    onCancel={() => setSwitching(null)}
                    onSubmit={async (input) => {
                      try {
                        await switchParticipantSide(event.id, current.participantId!, input)
                        await refresh()
                        setSwitching(null)
                      } catch (error) {
                        notify.error(error instanceof Error ? error.message : '편을 바꾸지 못했습니다')
                      }
                    }}
                  />
                )}
              </LaneBlock>
            )
          })}
        </Lanes>
      </Grid>

      {hidden > 0 && (
        <MoreBtn type="button" onClick={() => setShowAll(true)} title="나머지 나라도 보기">
          <LuChevronDown aria-hidden />+{hidden}
        </MoreBtn>
      )}
    </Strip>
  )
}

function SwitchForm({
  laneName,
  currentSideId,
  sides,
  onCancel,
  onSubmit,
}: {
  laneName: string
  currentSideId: string
  sides: ReadonlyArray<{ id: string; name: string; color: string }>
  onCancel: () => void
  onSubmit: (input: { sideId: string; at: { era: 'BC' | 'AD'; year: number; month: number | null; day: number | null }; reason: string | null }) => Promise<void>
}) {
  const others = sides.filter((side) => side.id !== currentSideId)
  const [sideId, setSideId] = useState(others[0]?.id ?? '')
  const [when, setWhen] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    const point = parseCompactPoint(when)
    if (!point || point === 'invalid') {
      notify.error('언제 넘어갔는지 적어 주세요 (예: 1943.10, 1944.8.23)')
      return
    }
    if (!sideId) return
    setBusy(true)
    await onSubmit({
      sideId,
      at: { era: point.era, year: point.year, month: point.month, day: point.day },
      reason: reason.trim() || null,
    })
    setBusy(false)
  }

  return (
    <Form
      aria-label={`${laneName} 편 바꾸기`}
      onSubmit={(formEvent) => {
        formEvent.preventDefault()
        void submit()
      }}
    >
      <LuArrowRightLeft aria-hidden />
      <SideChoices role="radiogroup" aria-label="넘어간 진영">
        {others.map((side) => (
          <SideChoice
            key={side.id}
            type="button"
            role="radio"
            aria-checked={sideId === side.id}
            $active={sideId === side.id}
            style={{ ['--side' as string]: side.color }}
            onClick={() => setSideId(side.id)}
          >
            <Dot style={{ background: side.color }} />
            {side.name}
          </SideChoice>
        ))}
      </SideChoices>
      <FieldInput
        aria-label="넘어간 시점"
        placeholder="언제 · 1943.10"
        value={when}
        autoFocus
        onChange={(changeEvent) => setWhen(changeEvent.target.value)}
        style={{ width: 120 }}
      />
      <FieldInput
        aria-label="넘어간 까닭"
        placeholder="왜 (선택)"
        value={reason}
        onChange={(changeEvent) => setReason(changeEvent.target.value)}
        style={{ flex: 1, minWidth: 140 }}
      />
      <RoundBtn type="submit" $primary disabled={busy || !sideId} aria-label="편 바꾸기 저장" title="저장">
        <LuCheck aria-hidden />
      </RoundBtn>
      <RoundBtn type="button" aria-label="취소" title="취소" onClick={onCancel}>
        <LuX aria-hidden />
      </RoundBtn>
    </Form>
  )
}

const NAME_COL = '132px'
const EDIT_COL = '28px'

const Strip = styled.section`
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px 16px 12px;
  border-radius: 16px;
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.025)')};
`

const FoldedStrip = styled.button`
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 12px;
  border: 0;
  border-radius: 999px;
  cursor: pointer;
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.035)')};
  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
  svg {
    width: 14px;
    height: 14px;
  }
`

const FoldedHint = styled.span`
  font-weight: 400;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const Head = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
`

const Title = styled.h3`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  svg {
    width: 15px;
    height: 15px;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

const SwitchCount = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-left: 2px;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)')};
  svg {
    width: 11px;
    height: 11px;
  }
`

const Legend = styled.div`
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
`

const LegendItem = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const Dot = styled.span`
  width: 8px;
  height: 8px;
  border-radius: 999px;
  flex-shrink: 0;
`

const Grid = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
`

const threeCols = ({ $edit }: { $edit?: boolean }) => `
  display: grid;
  grid-template-columns: ${NAME_COL} 1fr ${$edit ? EDIT_COL : '0px'};
  align-items: center;
  column-gap: ${$edit ? '10px' : '0px'};
`

const AxisRow = styled.div<{ $edit?: boolean }>`
  ${threeCols}
  height: 18px;
`

const Axis = styled.div`
  position: relative;
  height: 100%;
`

const Tick = styled.span`
  position: absolute;
  top: 0;
  transform: translateX(-50%);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
  white-space: nowrap;
`

const Lanes = styled.div`
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 4px;
`

const GuideLayer = styled.div<{ $edit?: boolean }>`
  ${threeCols}
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 2;
`

const GuideTrack = styled.div`
  position: relative;
  height: 100%;
`

const Guide = styled.div`
  position: absolute;
  top: -4px;
  bottom: -4px;
  width: 0;
  border-left: 1px dashed ${({ theme }) => theme.colors.text.tertiary};
`

const GuideLabel = styled.span`
  position: absolute;
  top: -20px;
  left: 0;
  transform: translateX(-50%);
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  color: ${({ theme }) => theme.colors.background.primary};
  background: ${({ theme }) => theme.colors.text.primary};
`

const LaneBlock = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
`

const LaneRow = styled.div<{ $edit?: boolean }>`
  ${threeCols}
  min-height: 22px;
`

const LaneName = styled.div`
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
  span:last-child {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`

const Flag = styled.span`
  font-size: 13px;
  line-height: 1;
`

const Track = styled.div`
  position: relative;
  height: 12px;
  border-radius: 999px;
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.035)')};
`

const Bar = styled.div`
  position: absolute;
  top: 0;
  bottom: 0;
  border-radius: 999px;
  background: color-mix(in srgb, var(--side) 62%, transparent);
  transition: background 120ms ease;
  &:hover {
    background: var(--side);
  }
`

const Seam = styled.span`
  position: absolute;
  left: 0;
  top: 50%;
  transform: translate(-50%, -50%);
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border-radius: 999px;
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) => theme.colors.background.primary};
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.18);
  z-index: 1;
  svg {
    width: 10px;
    height: 10px;
  }
`

const BarRemove = styled.button`
  position: absolute;
  right: 2px;
  top: 50%;
  transform: translateY(-50%);
  display: none;
  place-items: center;
  width: 14px;
  height: 14px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  cursor: pointer;
  color: #fff;
  background: rgba(0, 0, 0, 0.35);
  svg {
    width: 9px;
    height: 9px;
  }
  ${Bar}:hover & {
    display: grid;
  }
`

const SwitchBtn = styled.button<{ $active?: boolean }>`
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.text.tertiary};
  background: ${({ $active, theme }) =>
    $active ? (theme.mode === 'dark' ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.07)') : 'transparent'};
  opacity: ${({ $active }) => ($active ? 1 : 0)};
  transition: opacity 120ms ease;
  ${LaneRow}:hover &,
  &:focus-visible {
    opacity: 1;
  }
  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
  &:disabled {
    cursor: default;
    opacity: 0;
  }
  svg {
    width: 13px;
    height: 13px;
  }
`

const Form = styled.form`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-left: ${NAME_COL};
  padding: 8px 10px;
  border-radius: 12px;
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)')};
  > svg {
    width: 14px;
    height: 14px;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

const SideChoices = styled.div`
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
`

const SideChoice = styled.button<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 10px;
  border: 0;
  border-radius: 999px;
  cursor: pointer;
  font-size: 12px;
  font-weight: ${({ $active }) => ($active ? 700 : 500)};
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ $active }) =>
    $active ? 'color-mix(in srgb, var(--side) 18%, transparent)' : 'transparent'};
`

const FieldInput = styled.input`
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: 999px;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) => theme.colors.background.primary};
  outline: none;
  &:focus-visible {
    box-shadow: 0 0 0 2px ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.18)')};
  }
`

const RoundBtn = styled.button<{ $primary?: boolean }>`
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  cursor: pointer;
  color: ${({ $primary, theme }) => ($primary ? theme.colors.background.primary : theme.colors.text.secondary)};
  background: ${({ $primary, theme }) => ($primary ? theme.colors.text.primary : 'transparent')};
  &:disabled {
    opacity: 0.4;
    cursor: default;
  }
  svg {
    width: 14px;
    height: 14px;
  }
`

const MoreBtn = styled.button`
  align-self: center;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 24px;
  padding: 0 10px;
  border: 0;
  border-radius: 999px;
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: transparent;
  &:hover {
    background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)')};
  }
  svg {
    width: 13px;
    height: 13px;
  }
`
