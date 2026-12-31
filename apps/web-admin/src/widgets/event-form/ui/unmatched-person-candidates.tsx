/**
 * 사건 AI 초안의 '미등록 연관 후보' — 인물.
 *
 * 예전엔 '빠른 생성·연결'을 누르면 보이지 않는 곳에서 AI 인물 초안을 받아 이름·국적·생몰만 골라
 * 바로 저장했다(약력·장소·별칭·가족은 버려지고, AI가 실패하면 이름·국가만, 성별은 말없이 남성).
 *
 * 지금은 후보를 누르면 그 자리에서 AI 초안을 받아 **저장될 내용 전체를 카드로 보여 주고**,
 * - '생성·연결': 카드 내용 그대로(약력·단락·장소·별칭·가족 포함) 인물을 만들어 사건에 잇는다.
 * - '자세히 등록': 같은 초안을 채운 인물 등록 모달을 열어 고친 뒤 저장한다(필요할 때만 모달 위 모달).
 *
 * 서버가 표기만 비슷한 기존 인물(possibleMatches)을 함께 주면 — '스피티흐네 1세' ↔ 등록된 '프르셰미슬 스피티흐네' —
 * 초안부터 받지 않고 그 인물들을 먼저 보여 '이 인물로 연결'을 고르게 한다. 다른 사람이면 '그래도 새로 등록'.
 *
 * 서버가 비슷한 인물조차 못 찾았을 때(표기가 크게 다른 '원세개' ↔ '위안스카이', 한 글자 다른 세 글자 이름)를
 * 위해 펼친 후보 아래에 '등록된 인물에서 찾아 연결'을 둔다 — 공용 인물 고르기로 직접 찾아 잇는다.
 * 자동 대조를 아무리 고쳐도 놓치는 경우는 남으므로, 같은 인물을 또 만들지 않을 마지막 길이다.
 */
import { useCallback, useEffect, useRef, useState } from 'react'

import {
  FiChevronDown,
  FiChevronRight,
  FiPlus,
  FiRefreshCw,
  FiSearch,
  FiX,
} from 'react-icons/fi'
import styled, { css } from 'styled-components'

import {
  type EventFormAssistPossiblePersonMatch,
  type EventFormAssistUnmatchedPerson,
  type PersonFormAssistDate,
  type PersonFormAssistFamilyMember,
  type PersonFormAssistPlace,
  type PersonFormAssistResponse,
  assistPersonForm,
} from '@/shared/api/ai-copilot'
import { personCareerApi } from '@/shared/api/person-career'
import { createPerson, updatePerson } from '@/shared/api/persons'
import { getPersonDetailById } from '@/shared/api/persons-detail'
import { NICKNAME_TYPE_LABELS } from '@/shared/lib/nickname-type-labels'
import {
  type PersonAiDraftCountry,
  type PersonAiDraftGender,
  buildPersonCreateFromAiDraft,
  pickPersonAiDraftExtras,
  resolvePersonAiDraftCountry,
} from '@/shared/lib/person-ai-draft'
import {
  aiTenureBlockerText,
  aiTenureBlockers,
  aiTenurePolityLabel,
  aiTenureTitle,
  buildTenureCreateFromAiSuggestion,
  formatAiTenurePeriod,
} from '@/shared/lib/person-ai-tenure'
import { getPersonDisplayName } from '@/shared/lib/person-display-name'
import {
  CountryPicker,
  type CountryPickerPick,
  type CountryPickerProps,
} from '@/shared/ui/country-picker'
import { PersonPickerModal } from '@/shared/ui/person-picker'
import { notify } from '@/shared/ui/toast'
import { PersonRegisterViewModal } from '@/widgets/country/country-list/ui/person-register-view-modal'
import { activeInk } from '@/pages/events/create/event-create.styles'

import { InlineCountryQuickPicker } from './inline-entity-pickers'
import { InlinePersonQuickPicker } from './inline-person-picker'

export interface LinkedPersonSummary {
  id: string
  displayName: string
  countryId: string | null
  historicalCountryId: string | null
}

type CountryRef = {
  countryId?: string | null
  historicalCountryId?: string | null
}

export interface UnmatchedPersonCandidatesProps {
  candidates: ReadonlyArray<EventFormAssistUnmatchedPerson>
  /** AI에 함께 보내는 문맥(사건 제목) */
  eventTitle: string
  /**
   * 후보의 국적 힌트이자 AI가 못 맞출 때의 대체 국적 — 같은 진영의 참여국, 없으면 첫 참여국.
   * (첫 참여국만 넘기면 상대 진영 인물도 그 나라로 잡힌다: 레히펠트의 마자르 지휘관 → 동프랑크)
   */
  fallbackCountryFor: (
    candidate: EventFormAssistUnmatchedPerson,
  ) => CountryRef | null
  countryNameOf: (ref: CountryRef) => string | null
  /** 카드에서 국적을 직접 고를 때의 목록 — 사건 폼이 이미 받아 둔 것 */
  modernCountries: CountryPickerProps['modernCountries']
  historicalCountries: CountryPickerProps['historicalCountries']
  /** 인물이 저장되면 — 사건 핵심 인물·진영에 잇는 건 호출부 몫 */
  onLinked: (
    person: LinkedPersonSummary,
    candidate: EventFormAssistUnmatchedPerson,
  ) => void
  onDismiss: () => void
  /**
   * 참여 인물 칸 안에 끼울 때 — 머리줄(제목·닫기)과 왼쪽 선을 빼고 칩부터 그린다.
   * 감싸는 'AI가 찾은 인물' 블록이 제목·닫기를 가진다.
   */
  embedded?: boolean
  /** 이름 → 아카이브 근거 번호(없으면 빈 배열 = 근거 없음). 칩에 근거 여부를 붙인다 */
  groundingFor?: (name: string) => string[] | undefined
  /**
   * AI 스튜디오 사이드바용 인라인 모드:
   * - 국적 변경·기존 인물 찾기를 모달 팝업 대신 제자리 검색창으로 펼치고
   * - 초안 카드를 '이름·생몰년·성별·국적 + 바로 생성' 1~2줄 요약으로 시작하며 부가 초안은 접어 둔다.
   */
  inlineMode?: boolean
  /** 후보 하나만 담은 등록 창 — 칩 없이 바로 펼친다 */
  solo?: boolean
  eventYear?: number | null
}

type ResolvedCountry = PersonAiDraftCountry & {
  label: string
  /** ai = AI가 등록된 나라와 맞춤, event = 사건 참여국으로 대체, manual = 카드에서 고름 */
  source: 'ai' | 'event' | 'manual'
}

type DraftState =
  | { status: 'loading' }
  | { status: 'ready'; response: PersonFormAssistResponse }
  | { status: 'error'; message: string }

const DEATH_TYPE_LABELS: Record<string, string> = {
  NATURAL: '자연사',
  ILLNESS: '병사',
  ASSASSINATION: '암살',
  EXECUTION: '처형',
  BATTLE: '전사',
  ACCIDENT: '사고사',
  SUICIDE: '자살',
  UNKNOWN: '불명',
  OTHER: '기타',
}

const AFFILIATION_LABELS: Record<string, string> = {
  BIRTH_PLACE: '출생',
  DEATH_PLACE: '사망',
  CITIZENSHIP: '국적',
  PRIMARY_RESIDENCE: '거주',
  SERVED: '복무',
  EXILE: '망명',
  OTHER: '기타',
}

function formatDraftDate(
  date: PersonFormAssistDate | null | undefined,
): string {
  if (!date || date.isUnknown || !date.year) return '?'
  const parts = [date.era === 'BC' ? `기원전 ${date.year}` : String(date.year)]
  if (date.month) parts.push(String(date.month))
  if (date.month && date.day) parts.push(String(date.day))
  return `${parts.join('.')}${date.isApproximate ? '경' : ''}`
}

export function formatDraftLifespan(
  draft: PersonFormAssistResponse,
): string | null {
  const hasBirth = Boolean(draft.birth?.year) && !draft.birth.isUnknown
  const hasDeath =
    !draft.isAlive && Boolean(draft.death?.year) && !draft.death.isUnknown
  if (hasBirth || hasDeath) {
    return `${formatDraftDate(draft.birth)} – ${draft.isAlive ? '' : formatDraftDate(draft.death)}`.trim()
  }
  if (draft.floruitStartYear) {
    const era = draft.floruitEra === 'BC' ? '기원전 ' : ''
    return `활동 ${era}${draft.floruitStartYear}${draft.floruitEndYear ? `–${draft.floruitEndYear}` : ''}`
  }
  return null
}

function placeLabel(
  place: PersonFormAssistPlace | null | undefined,
): string | null {
  if (!place) return null
  const historical = place.historicalLabel?.trim()
  const modern = place.modernName?.trim()
  if (historical && modern && historical !== modern)
    return `${historical} (${modern})`
  return historical || modern || null
}

const familyName = (member: PersonFormAssistFamilyMember) =>
  getPersonDisplayName({ name: member.name, surname: member.surname })

/** AI 인물 초안 입력 — 이름(원어)만. 사건 제목은 contextHint로 따로 보낸다(섞으면 약력이 사건 위주가 된다) */
const promptFor = (candidate: EventFormAssistUnmatchedPerson) =>
  `${candidate.name}${candidate.originalName ? ` [${candidate.originalName}]` : ''}`.trim()

/** 동명이인 구분 단서 — 이 사건에 나온 인물 */
const contextHintFor = (eventTitle: string) =>
  eventTitle.trim() ? `‘${eventTitle.trim()}’에 관련된 인물` : null

const hasPossibleMatches = (candidate: EventFormAssistUnmatchedPerson) =>
  (candidate.possibleMatches?.length ?? 0) > 0

export function UnmatchedPersonCandidates({
  candidates,
  eventTitle,
  fallbackCountryFor,
  countryNameOf,
  modernCountries,
  historicalCountries,
  onLinked,
  onDismiss,
  embedded = false,
  groundingFor,
  inlineMode = false,
  solo = false,
  eventYear = null,
}: UnmatchedPersonCandidatesProps) {
  const [openName, setOpenName] = useState<string | null>(null)
  /** '등록된 인물에서 찾아 연결'로 인물 고르기를 연 후보 */
  const [searchExistingFor, setSearchExistingFor] =
    useState<EventFormAssistUnmatchedPerson | null>(null)
  const regionRef = useRef<HTMLDivElement>(null)

  /*
   * 펼친 후보 카드의 Esc는 카드만 접는다. 등록 모달의 Esc 리스너는 모달 루트에 직접 걸려
   * React보다 먼저 받으므로(버블 단계), 여기서는 캡처 단계에서 먼저 받아 멈춘다.
   * 예전엔 카드를 펼친 채 Esc를 누르면 등록창 전체를 닫을지 물었다.
   */
  useEffect(() => {
    const region = regionRef.current
    if (!region || !openName || solo) return
    const handleEscape = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key !== 'Escape') return
      const target = keyEvent.target as HTMLElement | null
      if (target?.getAttribute?.('role') === 'combobox' && target.getAttribute('aria-expanded') === 'true') return
      keyEvent.stopPropagation()
      keyEvent.preventDefault()
      setOpenName(null)
      region.querySelector<HTMLElement>('[aria-expanded="true"]')?.focus()
    }
    region.addEventListener('keydown', handleEscape, true)
    return () => region.removeEventListener('keydown', handleEscape, true)
  }, [openName, solo])
  const [drafts, setDrafts] = useState<Record<string, DraftState>>({})
  const [genderByName, setGenderByName] = useState<
    Record<string, PersonAiDraftGender>
  >({})
  const [creatingName, setCreatingName] = useState<string | null>(null)
  /** 카드에서 직접 고른 국적 — AI·사건 참여국보다 우선 */
  const [pickedCountryByName, setPickedCountryByName] = useState<
    Record<string, CountryPickerPick>
  >({})
  const [countryPickerFor, setCountryPickerFor] = useState<string | null>(null)
  const [detailCandidate, setDetailCandidate] =
    useState<EventFormAssistUnmatchedPerson | null>(null)
  /** 기존 인물 후보가 있었지만 '그래도 새로 등록'을 고른 후보 이름 */
  const [createNewNames, setCreateNewNames] = useState<ReadonlySet<string>>(
    () => new Set(),
  )
  const [linkingPersonId, setLinkingPersonId] = useState<string | null>(null)

  const loadDraft = useCallback(
    (candidate: EventFormAssistUnmatchedPerson) => {
      setDrafts((prev) => ({
        ...prev,
        [candidate.name]: { status: 'loading' },
      }))
      const fallbackCountry = fallbackCountryFor(candidate)
      void assistPersonForm({
        promptOrText: promptFor(candidate),
        contextHint: contextHintFor(eventTitle),
        countryId: fallbackCountry?.countryId || null,
        historicalCountryId: fallbackCountry?.historicalCountryId || null,
      })
        .then((response) => {
          setDrafts((prev) => ({
            ...prev,
            [candidate.name]: { status: 'ready', response },
          }))
        })
        .catch((error: unknown) => {
          setDrafts((prev) => ({
            ...prev,
            [candidate.name]: {
              status: 'error',
              message:
                error instanceof Error
                  ? error.message
                  : 'AI 인물 초안을 받지 못했습니다.',
            },
          }))
        })
    },
    [eventTitle, fallbackCountryFor],
  )

  const toggle = (candidate: EventFormAssistUnmatchedPerson) => {
    if (openName === candidate.name) {
      setOpenName(null)
      return
    }
    setOpenName(candidate.name)
    // 이미 등록된 인물일 수 있으면 초안(AI 호출)은 '그래도 새로 등록'을 고른 뒤에 받는다
    if (hasPossibleMatches(candidate) && !createNewNames.has(candidate.name)) {
      return
    }
    if (!drafts[candidate.name]) loadDraft(candidate)
  }

  const soloOpenedRef = useRef(false)
  useEffect(() => {
    if (!solo || soloOpenedRef.current || !candidates[0]) return
    soloOpenedRef.current = true
    toggle(candidates[0])
  })

  const chooseCreateNew = (candidate: EventFormAssistUnmatchedPerson) => {
    setCreateNewNames((prev) => new Set(prev).add(candidate.name))
    if (!drafts[candidate.name]) loadDraft(candidate)
  }

  /** 후보의 국적 — 직접 고른 것 > AI 매칭 > 같은 진영 참여국 */
  const countryFor = (
    candidate: EventFormAssistUnmatchedPerson,
  ): ResolvedCountry | null => {
    const picked = pickedCountryByName[candidate.name]
    if (picked) {
      return {
        countryId: picked.isHistorical ? null : picked.id,
        historicalCountryId: picked.isHistorical ? picked.id : null,
        fromFallback: false,
        label: picked.name,
        source: 'manual',
      }
    }
    const state = drafts[candidate.name]
    const draft = state?.status === 'ready' ? state.response : null
    const resolved = resolvePersonAiDraftCountry(
      draft,
      fallbackCountryFor(candidate),
    )
    if (!resolved) return null
    return {
      ...resolved,
      label:
        (!resolved.fromFallback && draft?.matchedCountryName) ||
        countryNameOf(resolved) ||
        '선택됨',
      source: resolved.fromFallback ? 'event' : 'ai',
    }
  }

  const summaryOf = useCallback(
    async (personId: string, candidate: EventFormAssistUnmatchedPerson) => {
      const detail = await getPersonDetailById(personId)
      const summary: LinkedPersonSummary = {
        id: personId,
        displayName: detail ? getPersonDisplayName(detail) : candidate.name,
        // 응답의 countryId는 역사 국가만 있는 인물에도 역사 국가 id가 채워져 온다 — 주 국적은 하나만
        countryId: detail?.historicalCountryId
          ? null
          : (detail?.countryId ?? null),
        historicalCountryId: detail?.historicalCountryId ?? null,
      }
      return { summary, detail }
    },
    [],
  )

  const linkCreated = useCallback(
    async (personId: string, candidate: EventFormAssistUnmatchedPerson) => {
      const result = await summaryOf(personId, candidate)
      onLinked(result.summary, candidate)
      return result
    },
    [onLinked, summaryOf],
  )

  /**
   * '자세히 등록'으로 저장했지만 아직 사건에 잇지 않은 인물 — 모달을 닫을 때 잇는다.
   * 저장 즉시 이으면 후보가 목록에서 빠지고, 마지막 후보였다면 호스트가 이 블록째 내려
   * 모달이 3단계(재위·재임)·4단계(인간관계) 도중에 사라졌다.
   */
  const pendingDetailLinksRef = useRef<
    Array<{ summary: LinkedPersonSummary; candidate: EventFormAssistUnmatchedPerson }>
  >([])
  const onLinkedRef = useRef(onLinked)
  onLinkedRef.current = onLinked
  const detailOpenRef = useRef(false)

  const flushPendingDetailLinks = useCallback(() => {
    const pending = pendingDetailLinksRef.current
    pendingDetailLinksRef.current = []
    for (const { summary, candidate } of pending) {
      onLinkedRef.current(summary, candidate)
      notify.success(`‘${summary.displayName}’ 인물을 사건 핵심 인물에 연결했습니다.`)
    }
  }, [])

  // 모달이 열린 채 블록이 내려가도(사건 폼 닫기 등) 저장한 인물은 잇는다
  useEffect(() => flushPendingDetailLinks, [flushPendingDetailLinks])

  const linkExisting = async (
    personId: string,
    candidate: EventFormAssistUnmatchedPerson,
  ) => {
    if (linkingPersonId) return
    setLinkingPersonId(personId)
    try {
      const { summary } = await linkCreated(personId, candidate)
      notify.success(
        `이미 등록된 ‘${summary.displayName}’ 인물을 사건 핵심 인물에 연결했습니다.`,
      )
      setOpenName(null)
    } catch (error) {
      notify.error(
        error instanceof Error
          ? error.message
          : '기존 인물을 사건에 연결하지 못했습니다.',
      )
    } finally {
      setLinkingPersonId(null)
    }
  }

  const quickCreate = async (candidate: EventFormAssistUnmatchedPerson) => {
    const state = drafts[candidate.name]
    if (creatingName || state?.status !== 'ready') return
    const draft = state.response
    const country = countryFor(candidate)
    if (!country) {
      notify.error(
        '국적을 정할 수 없습니다. 참여 국가를 1개 이상 선택하거나 자세히 등록으로 지정해 주세요.',
      )
      return
    }
    setCreatingName(candidate.name)
    try {
      const created = await createPerson(
        buildPersonCreateFromAiDraft(draft, {
          candidateName: candidate.name,
          country,
          gender: genderByName[candidate.name] ?? null,
        }),
      )
      const displayName = getPersonDisplayName(created)
      // 재위·재임 — 직위·국가·시작 연도가 맞춰진 후보만. 하나가 실패해도 인물 연결은 그대로 간다
      const tenurePayloads = (draft.tenures ?? [])
        .map((suggestion) =>
          buildTenureCreateFromAiSuggestion(created.id, suggestion),
        )
        .filter((payload) => payload !== null)
      let tenureSaved = 0
      for (const payload of tenurePayloads) {
        try {
          await personCareerApi.addGovernmentPositionTenure(payload)
          tenureSaved += 1
        } catch {
          // 아래 안내에서 실패 건수로 알린다
        }
      }
      onLinked(
        {
          id: created.id,
          displayName,
          countryId: country.countryId,
          historicalCountryId: country.historicalCountryId,
        },
        candidate,
      )
      const tenureNote =
        tenurePayloads.length === 0
          ? ''
          : tenureSaved === tenurePayloads.length
            ? ` 재위·재임 ${tenureSaved}건도 함께 등록했습니다.`
            : ` 재위·재임 ${tenurePayloads.length}건 중 ${tenurePayloads.length - tenureSaved}건은 등록하지 못했습니다 — 인물 상세에서 추가해 주세요.`
      notify.success(
        `‘${displayName}’ 인물을 생성하고 사건 핵심 인물에 연결했습니다.${tenureNote}`,
      )
      setOpenName(null)
    } catch (error) {
      notify.error(
        error instanceof Error ? error.message : '인물 생성에 실패했습니다.',
      )
    } finally {
      setCreatingName(null)
    }
  }

  /** '자세히 등록'으로 저장된 인물 — 폼에 칸이 없는 단락·영향력은 여기서 붙이고 사건에 잇는다 */
  const handleDetailCreated = async (personId: string) => {
    const candidate = detailCandidate
    if (!candidate || !personId) return
    try {
      const { summary, detail } = await summaryOf(personId, candidate)
      pendingDetailLinksRef.current.push({ summary, candidate })
      // 조회가 끝나기 전에 모달을 이미 닫았으면 바로 잇는다
      if (!detailOpenRef.current) flushPendingDetailLinks()
      const state = drafts[candidate.name]
      const extras = pickPersonAiDraftExtras(
        state?.status === 'ready' ? state.response : null,
      )
      if (extras) {
        const missing: Record<string, unknown> = {}
        if (extras.sections && !(detail?.sections?.length > 0))
          missing.sections = extras.sections
        if (extras.influence !== undefined && detail?.influence == null) {
          missing.influence = extras.influence
        }
        if (Object.keys(missing).length) await updatePerson(personId, missing)
      }
    } catch (error) {
      notify.error(
        error instanceof Error
          ? error.message
          : '저장한 인물을 사건에 연결하지 못했습니다.',
      )
    }
  }

  /** 모달에 넘길 초안 — 카드에서 고른 성별과 대체 국적을 반영해, 모달도 카드와 같은 상태로 열린다 */
  const draftForModal = (candidate: EventFormAssistUnmatchedPerson) => {
    const state = drafts[candidate.name]
    if (state?.status !== 'ready') return null
    const country = countryFor(candidate)
    const response: PersonFormAssistResponse = {
      ...state.response,
      gender: genderByName[candidate.name] ?? state.response.gender,
      ...(country
        ? {
            matchedCountryId: country.countryId,
            matchedHistoricalCountryId: country.historicalCountryId,
            matchedCountryName: country.label,
          }
        : {}),
    }
    return { prompt: promptFor(candidate), response }
  }

  detailOpenRef.current = detailCandidate !== null
  // 자세히 등록 모달은 후보가 다 연결돼 목록이 비어도(저장 → 재위·재임 단계) 열려 있어야 한다
  const detailModal = detailCandidate && (
    <PersonRegisterViewModal
      isOpen
      onClose={() => {
        setDetailCandidate(null)
        flushPendingDetailLinks()
      }}
      onViewDetail={false}
      initialAiDraft={draftForModal(detailCandidate)}
      onPersonCreated={(personId) => void handleDetailCreated(personId)}
    />
  )

  if (candidates.length === 0) return detailModal || null

  return (
    <Region ref={regionRef} role="region" aria-label="미등록 연관 후보 인물" $embedded={embedded}>
      {!embedded && (
        <Head>
          <LeadLabel>미등록 연관 후보</LeadLabel>
          <HeadHint>눌러서 AI 초안을 확인한 뒤 생성하세요</HeadHint>
          <DismissBtn
            type="button"
            aria-label="미등록 후보 안내 닫기"
            title="닫기"
            onClick={onDismiss}
          >
            <FiX size={13.5} aria-hidden="true" />
          </DismissBtn>
        </Head>
      )}
      {!solo && (
      <Chips>
        {candidates.map((candidate) => {
          const isOpen = openName === candidate.name
          return (
            <Chip
              key={candidate.name}
              type="button"
              $active={isOpen}
              aria-expanded={isOpen}
              onClick={() => toggle(candidate)}
            >
              <ChipCategory>인물</ChipCategory>
              <strong>{candidate.name}</strong>
              {candidate.role && (
                <ChipSub title={candidate.role}>{candidate.role}</ChipSub>
              )}
              {(() => {
                const refKeys = groundingFor?.(candidate.name)
                if (!refKeys) return null
                return refKeys.length > 0 ? (
                  <ChipGround title={`아카이브 기록 ${refKeys.join(', ')}에 나옵니다`}>
                    근거 {refKeys.join('·')}
                  </ChipGround>
                ) : (
                  <ChipGround
                    $missing
                    title="아카이브에서 이 인물이 나오는 기록을 찾지 못했습니다 — 직접 확인해 주세요"
                  >
                    확인 필요
                  </ChipGround>
                )
              })()}
              {hasPossibleMatches(candidate) &&
                !createNewNames.has(candidate.name) && (
                  <Tag title="이미 등록된 인물일 수 있습니다">등록됨?</Tag>
                )}
              {isOpen ? (
                <FiChevronDown size={13} />
              ) : (
                <FiChevronRight size={13} />
              )}
            </Chip>
          )
        })}
      </Chips>
      )}

      {candidates
        .filter((candidate) => candidate.name === openName)
        .map((candidate) =>
          hasPossibleMatches(candidate) &&
          !createNewNames.has(candidate.name) ? (
            <ExistingMatchCard
              key={candidate.name}
              candidate={candidate}
              linkingPersonId={linkingPersonId}
              onLink={(match) => void linkExisting(match.personId, candidate)}
              onCreateNew={() => chooseCreateNew(candidate)}
            />
          ) : (
            <CandidateCard
              key={candidate.name}
              candidate={candidate}
              state={drafts[candidate.name]}
              gender={genderByName[candidate.name] ?? null}
              onGenderChange={(gender) =>
                setGenderByName((prev) => ({
                  ...prev,
                  [candidate.name]: gender,
                }))
              }
              country={countryFor(candidate)}
              onPickCountry={() =>
                setCountryPickerFor((prev) =>
                  inlineMode && prev === candidate.name ? null : candidate.name,
                )
              }
              inlineMode={inlineMode}
              inlineCountryOpen={
                inlineMode && countryPickerFor === candidate.name
              }
              modernCountries={modernCountries}
              historicalCountries={historicalCountries}
              eventYear={eventYear}
              onInlineCountrySelect={(pick) => {
                setPickedCountryByName((prev) => ({
                  ...prev,
                  [candidate.name]: pick,
                }))
                setCountryPickerFor(null)
              }}
              onInlineCountryClose={() => setCountryPickerFor(null)}
              creating={creatingName === candidate.name}
              onRetry={() => loadDraft(candidate)}
              onCreate={() => void quickCreate(candidate)}
              onOpenDetail={() => setDetailCandidate(candidate)}
            />
          ),
        )}

      {openName && candidates.some((candidate) => candidate.name === openName) && (
        <>
          <FindExistingRow>
            <ActionHint>
              이미 등록된 인물인데 목록에 없나요? 표기가 다르면 AI가 못 찾을 수 있습니다.
            </ActionHint>
            <GhostBtn
              type="button"
              disabled={linkingPersonId !== null}
              onClick={() => {
                const activeCandidate =
                  candidates.find((candidate) => candidate.name === openName) ??
                  null
                setSearchExistingFor((prev) =>
                  inlineMode && prev?.name === activeCandidate?.name
                    ? null
                    : activeCandidate,
                )
              }}
            >
              <FiSearch size={12} aria-hidden="true" />{' '}
              {inlineMode && searchExistingFor?.name === openName
                ? '인물 검색 접기'
                : '등록된 인물에서 찾아 연결'}
            </GhostBtn>
          </FindExistingRow>
          {inlineMode && searchExistingFor && searchExistingFor.name === openName && (
            <InlinePersonQuickPicker
              initialQuery={existingSearchQuery(searchExistingFor)}
              disabled={linkingPersonId !== null}
              ariaLabel={`‘${searchExistingFor.name}’ 인라인 인물 검색`}
              onSelect={(personId) => {
                const targetCandidate = searchExistingFor
                setSearchExistingFor(null)
                void linkExisting(personId, targetCandidate)
              }}
              onClose={() => setSearchExistingFor(null)}
            />
          )}
        </>
      )}

      {!inlineMode && searchExistingFor && (
        <PersonPickerModal
          title={`‘${searchExistingFor.name}’과(와) 같은 등록 인물 찾기`}
          searchPlaceholder="이름·원어 이름·생몰 연도로 검색"
          initialQuery={existingSearchQuery(searchExistingFor)}
          allowCreate={false}
          onSelect={(personId) => {
            const candidate = searchExistingFor
            setSearchExistingFor(null)
            void linkExisting(personId, candidate)
          }}
          onClose={() => setSearchExistingFor(null)}
        />
      )}

      {!inlineMode && countryPickerFor && (
        <CountryPicker
          isOpen
          onClose={() => setCountryPickerFor(null)}
          mode="single"
          title={`‘${countryPickerFor}’ 국적 선택`}
          modernCountries={modernCountries}
          historicalCountries={historicalCountries}
          initialKind="historical"
          onSelect={(pick) => {
            setPickedCountryByName((prev) => ({
              ...prev,
              [countryPickerFor]: pick,
            }))
            setCountryPickerFor(null)
          }}
        />
      )}
      {detailModal}
    </Region>
  )
}

/**
 * 인물 고르기의 첫 검색어 — 원어 이름에 한자·가나가 있으면 그것(한글 표기가 달라도 원어로 찾힌다),
 * 아니면 이름의 첫 낱말(성·이름 한쪽만 달라도 걸리게). 한 낱말 이름은 그대로.
 */
export function existingSearchQuery(candidate: EventFormAssistUnmatchedPerson): string {
  const cjk = [...(candidate.originalName ?? '')]
    .filter((char) => /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(char))
    .join('')
  if (cjk.length >= 2) return cjk
  const words = candidate.name.trim().split(/\s+/).filter(Boolean)
  return words.length > 1 ? words[0] : candidate.name.trim()
}

interface ExistingMatchCardProps {
  candidate: EventFormAssistUnmatchedPerson
  linkingPersonId: string | null
  onLink: (match: EventFormAssistPossiblePersonMatch) => void
  onCreateNew: () => void
}

/** 표기만 비슷한 기존 인물 — 같은 사람이면 연결, 아니면 새로 등록 */
function ExistingMatchCard({
  candidate,
  linkingPersonId,
  onLink,
  onCreateNew,
}: ExistingMatchCardProps) {
  const matches = candidate.possibleMatches ?? []
  return (
    <Card>
      <WarnLine>
        ‘{candidate.name}’은(는) 이미 등록된 인물일 수 있습니다. 같은 사람이면
        연결하세요.
      </WarnLine>
      <MatchList>
        {matches.map((match) => (
          <MatchRow key={match.personId}>
            <MatchName>
              <strong>{match.name}</strong>
              {match.originalName && (
                <OriginalName>{match.originalName}</OriginalName>
              )}
              {match.lifeLabel && <Lifespan>{match.lifeLabel}</Lifespan>}
            </MatchName>
            <GhostBtn
              type="button"
              disabled={linkingPersonId !== null}
              onClick={() => onLink(match)}
            >
              {linkingPersonId === match.personId ? (
                <SpinIcon size={12} aria-hidden="true" />
              ) : null}
              이 인물로 연결
            </GhostBtn>
          </MatchRow>
        ))}
      </MatchList>
      <Actions>
        <ActionHint>다른 사람이면 AI 초안을 받아 새로 등록합니다.</ActionHint>
        <GhostBtn
          type="button"
          disabled={linkingPersonId !== null}
          onClick={onCreateNew}
        >
          <FiPlus size={12} aria-hidden="true" /> 그래도 새로 등록
        </GhostBtn>
      </Actions>
    </Card>
  )
}

interface CandidateCardProps {
  candidate: EventFormAssistUnmatchedPerson
  state: DraftState | undefined
  gender: PersonAiDraftGender | null
  onGenderChange: (gender: PersonAiDraftGender) => void
  country: ResolvedCountry | null
  onPickCountry: () => void
  inlineMode?: boolean
  inlineCountryOpen?: boolean
  modernCountries?: CountryPickerProps['modernCountries']
  historicalCountries?: CountryPickerProps['historicalCountries']
  eventYear?: number | null
  onInlineCountrySelect?: (pick: CountryPickerPick) => void
  onInlineCountryClose?: () => void
  creating: boolean
  onRetry: () => void
  onCreate: () => void
  onOpenDetail: () => void
}

function CandidateCard({
  candidate,
  state,
  gender,
  onGenderChange,
  country,
  onPickCountry,
  inlineMode = false,
  inlineCountryOpen = false,
  modernCountries = [],
  historicalCountries = [],
  eventYear = null,
  onInlineCountrySelect,
  onInlineCountryClose,
  creating,
  onRetry,
  onCreate,
  onOpenDetail,
}: CandidateCardProps) {
  const [detailsExpanded, setDetailsExpanded] = useState(false)
  if (!state || state.status === 'loading') {
    return (
      <Card aria-busy="true">
        <Muted>
          <SpinIcon size={12} aria-hidden="true" /> ‘{candidate.name}’ AI 인물
          초안을 받는 중…
        </Muted>
      </Card>
    )
  }
  if (state.status === 'error') {
    return (
      <Card>
        <WarnLine role="alert">
          AI 인물 초안을 받지 못했습니다: {state.message}
        </WarnLine>
        <Actions>
          <GhostBtn type="button" onClick={onOpenDetail}>
            직접 등록
          </GhostBtn>
          <PrimaryBtn type="button" onClick={onRetry}>
            <FiRefreshCw size={12} aria-hidden="true" /> 다시 시도
          </PrimaryBtn>
        </Actions>
      </Card>
    )
  }

  const draft = state.response
  const effectiveGender = gender ?? draft.gender
  const displayName = getPersonDisplayName({
    name: draft.name || candidate.name,
    surname: draft.surname,
    middleName: draft.middleName,
    nameDisplayOrder: draft.nameDisplayOrder,
  })
  const lifespan = formatDraftLifespan(draft)
  const places = [
    ['출생', placeLabel(draft.birthPlace)],
    ['사망', draft.isAlive ? null : placeLabel(draft.deathPlace)],
    ['묘소', draft.isAlive ? null : placeLabel(draft.burialPlace)],
  ].filter((entry): entry is [string, string] => Boolean(entry[1]))
  const family = [
    [
      '아버지',
      draft.father ? familyName(draft.father) : null,
      draft.suggestedFatherName,
    ],
    [
      '어머니',
      draft.mother ? familyName(draft.mother) : null,
      draft.suggestedMotherName,
    ],
    [
      '양부',
      draft.adoptiveFather ? familyName(draft.adoptiveFather) : null,
      null,
    ],
    [
      '양모',
      draft.adoptiveMother ? familyName(draft.adoptiveMother) : null,
      null,
    ],
  ] as const
  const familyLinked = family.filter(([, linked]) => linked)
  const familyUnlinked = family.filter(
    ([, linked, suggested]) => !linked && suggested,
  )
  const spouses = draft.spouses.filter((spouse) => spouse.person?.personId)
  const affiliations = draft.countryAffiliations.filter(
    (aff) => aff.matchedCountryId || aff.matchedHistoricalCountryId,
  )
  const deathLine = !draft.isAlive
    ? [
        draft.deathType ? DEATH_TYPE_LABELS[draft.deathType] : null,
        draft.deathCause?.trim(),
      ]
        .filter(Boolean)
        .join(' · ')
    : ''
  const sections = draft.sections.filter(
    (section) => section.title?.trim() && section.content?.trim(),
  )
  const tenures = draft.tenures ?? []
  const readyTenureCount = tenures.filter(
    (suggestion) => aiTenureBlockers(suggestion).length === 0,
  ).length
  const canCreate = Boolean(country) && Boolean(effectiveGender) && !creating

  return (
    <Card>
      <CardTitleRow>
        <CardTitle>{displayName}</CardTitle>
        {draft.originalName && <Muted>{draft.originalName}</Muted>}
        {lifespan && <Lifespan>{lifespan}</Lifespan>}
      </CardTitleRow>

      {(draft.fallbackNotice || draft.errorDetail) && (
        <WarnLine role="status">
          {draft.fallbackNotice || draft.errorDetail}
        </WarnLine>
      )}

      <Facts>
        {(candidate.role || candidate.note) && (
          <>
            <dt>사건 역할</dt>
            <dd>
              {candidate.role && <strong>{candidate.role}</strong>}
              {candidate.role && candidate.note ? ' — ' : ''}
              {candidate.note}
            </dd>
          </>
        )}
        <dt>성별</dt>
        <dd>
          <GenderGroup role="radiogroup" aria-label="성별">
            {(['MALE', 'FEMALE'] as const).map((value) => (
              <GenderBtn
                key={value}
                type="button"
                role="radio"
                aria-checked={effectiveGender === value}
                $active={effectiveGender === value}
                onClick={() => onGenderChange(value)}
              >
                {value === 'MALE' ? '남성' : '여성'}
              </GenderBtn>
            ))}
          </GenderGroup>
          {!effectiveGender && (
            <InlineWarn>AI가 정하지 못했습니다 — 골라 주세요</InlineWarn>
          )}
        </dd>

        <dt>국적</dt>
        <dd>
          {country ? (
            <>
              {country.label}
              {country.source === 'event' && <Tag>사건 참여국으로 대체</Tag>}
            </>
          ) : (
            <InlineWarn>
              {draft.suggestedCountryName
                ? `AI 추천 ‘${draft.suggestedCountryName}’이(가) 등록된 나라와 맞지 않습니다`
                : '정할 수 없습니다'}
            </InlineWarn>
          )}
          <LinkBtn type="button" onClick={onPickCountry}>
            {inlineCountryOpen ? '접기' : country ? '변경' : '국적 선택'}
          </LinkBtn>
          {inlineCountryOpen && onInlineCountrySelect && onInlineCountryClose && (
            <InlineCountryQuickPicker
              initialQuery={draft.suggestedCountryName ?? ''}
              eventYear={eventYear}
              modernCountries={modernCountries}
              historicalCountries={historicalCountries}
              ariaLabel={`‘${displayName}’ 국적 인라인 검색`}
              onSelect={onInlineCountrySelect}
              onClose={onInlineCountryClose}
            />
          )}
        </dd>

        {(!inlineMode || detailsExpanded) && (
          <>
            {(draft.matchedDynastyName || draft.suggestedDynastyName) && (
          <>
            <dt>가문</dt>
            <dd>
              {draft.matchedDynastyName ?? (
                <Unlinked title="DB에 없는 가문이라 연결되지 않습니다">
                  {draft.suggestedDynastyName} · 미등록
                </Unlinked>
              )}
            </dd>
          </>
        )}
        {(draft.matchedReligionName || draft.suggestedReligionName) && (
          <>
            <dt>종교</dt>
            <dd>
              {draft.matchedReligionName ?? (
                <Unlinked title="DB에 없는 종교라 연결되지 않습니다">
                  {draft.suggestedReligionName} · 미등록
                </Unlinked>
              )}
            </dd>
          </>
        )}
        {places.length > 0 && (
          <>
            <dt>장소</dt>
            <dd>
              {places.map(([label, value]) => `${label} ${value}`).join(' · ')}
            </dd>
          </>
        )}
        {deathLine && (
          <>
            <dt>사망</dt>
            <dd>{deathLine}</dd>
          </>
        )}
        {draft.nicknames.length > 0 && (
          <>
            <dt>별칭</dt>
            <dd>
              {draft.nicknames
                .map((nick) => {
                  const typeLabel = NICKNAME_TYPE_LABELS[nick.type]
                  return typeLabel
                    ? `${nick.nickname}(${typeLabel})`
                    : nick.nickname
                })
                .join(', ')}
            </dd>
          </>
        )}
        {(familyLinked.length > 0 ||
          familyUnlinked.length > 0 ||
          spouses.length > 0) && (
          <>
            <dt>가족</dt>
            <dd>
              {[
                ...familyLinked.map(([label, linked]) => `${label} ${linked}`),
                ...spouses.map(
                  (spouse) => `배우자 ${familyName(spouse.person)}`,
                ),
              ].join(' · ')}
              {familyUnlinked.map(([label, , suggested]) => (
                <Unlinked
                  key={label}
                  title="DB에 없는 인물이라 연결되지 않습니다"
                >
                  {label} {suggested} · 미등록
                </Unlinked>
              ))}
            </dd>
          </>
        )}
        {affiliations.length > 0 && (
          <>
            <dt>추가 소속</dt>
            <dd>
              {affiliations
                .map((aff) =>
                  `${AFFILIATION_LABELS[aff.affiliationType] ?? ''} ${aff.countryName}`.trim(),
                )
                .join(' · ')}
            </dd>
          </>
        )}
        {tenures.length > 0 && (
          <>
            <dt>재위·재임</dt>
            <dd>
              <TenureLines>
                {tenures.map((suggestion, index) => {
                  const blockers = aiTenureBlockers(suggestion)
                  const line = [
                    `${suggestion.isMonarchical ? '재위' : '재임'} ${aiTenureTitle(suggestion)}`,
                    aiTenurePolityLabel(suggestion),
                    formatAiTenurePeriod(suggestion),
                  ]
                    .filter(Boolean)
                    .join(' · ')
                  return (
                    <li key={`${line}-${index}`}>
                      {blockers.length === 0 ? (
                        line
                      ) : (
                        <Unlinked title="자세히 등록의 재위·재임 단계에서 고쳐 추가할 수 있습니다">
                          {line} · {aiTenureBlockerText(blockers)}
                        </Unlinked>
                      )}
                    </li>
                  )
                })}
              </TenureLines>
            </dd>
          </>
        )}
        {draft.biography?.trim() && (
          <>
            <dt>약력</dt>
            <dd>
              <Biography>{draft.biography.trim()}</Biography>
            </dd>
          </>
        )}
        {sections.length > 0 && (
          <>
            <dt>단락</dt>
            <dd>
              {sections.map((section) => section.title.trim()).join(' · ')}
            </dd>
          </>
        )}
          </>
        )}
      </Facts>

      {inlineMode && (
        <GhostBtn
          type="button"
          onClick={() => setDetailsExpanded((open) => !open)}
        >
          {detailsExpanded
            ? '세부 초안 접기 ▴'
            : '세부 초안 보기 (약력·가족·재위) ▾'}
        </GhostBtn>
      )}

      <Actions>
        <ActionHint>
          {readyTenureCount < tenures.length
            ? `위 내용이 저장되고 사건 핵심 인물로 연결됩니다 — 재위·재임은 ${readyTenureCount}건만 함께 저장되고, 나머지는 자세히 등록에서 고칩니다`
            : '위 내용이 모두 저장되고 사건 핵심 인물로 연결됩니다'}
        </ActionHint>
        <GhostBtn type="button" onClick={onOpenDetail} disabled={creating}>
          자세히 등록
        </GhostBtn>
        <PrimaryBtn
          type="button"
          onClick={onCreate}
          disabled={!canCreate}
          title={
            !country
              ? '국적을 정할 수 없습니다'
              : !effectiveGender
                ? '성별을 골라 주세요'
                : undefined
          }
        >
          {creating ? (
            <SpinIcon size={12} aria-hidden="true" />
          ) : (
            <FiPlus size={12.5} aria-hidden="true" />
          )}
          {creating ? '생성 중…' : '생성·연결'}
        </PrimaryBtn>
      </Actions>
    </Card>
  )
}

// ─── styles ────────────────────────────────────────────────────────────────

const accent = css`
  color: ${({ theme }) => (theme.mode === 'dark' ? '#e5e5e5' : '#1f1f1f')};
`

const TenureLines = styled.ul`
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 2px;
`

const Region = styled.div<{ $embedded?: boolean }>`
  margin-bottom: ${({ $embedded }) => ($embedded ? '0' : '14px')};
  padding: ${({ $embedded }) => ($embedded ? '0' : '8px 12px')};
  border-radius: ${({ $embedded }) => ($embedded ? '0' : '10px')};
  border: ${({ $embedded, theme }) =>
    $embedded
      ? 'none'
      : `1px solid ${theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.156)' : 'rgba(128, 128, 128, 0.2)'}`};
  background: ${({ $embedded, theme }) =>
    $embedded
      ? 'transparent'
      : theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.05)'
        : 'rgba(128, 128, 128, 0.025)'};
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 12px;
`

const Head = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
`

const LeadLabel = styled.strong`
  font-weight: 650;
  ${accent}
`

const HeadHint = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 11.5px;
`

const DismissBtn = styled.button`
  margin-left: auto;
  width: 24px;
  height: 24px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const Chips = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

const Chip = styled.button<{ $active: boolean }>`
  height: 28px;
  max-width: 100%;
  padding: 0 11px;
  border-radius: 999px;
  border: 1px solid
    ${({ $active, theme }) =>
      $active
        ? theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.32)'
          : 'rgba(128, 128, 128, 0.5)'
        : theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.208)'
          : 'rgba(128, 128, 128, 0.22)'};
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.22)'
        : 'rgba(128, 128, 128, 0.1)'
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.03)'
        : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 12px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  cursor: pointer;
  transition:
    border-color 0.14s ease,
    background-color 0.14s ease;

  &:hover {
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? '#e5e5e5' : '#1f1f1f'};
  }

  strong {
    font-weight: 650;
    flex-shrink: 0;
  }

  svg {
    flex-shrink: 0;
    ${accent}
  }
`

const ChipCategory = styled.span`
  color: ${({ theme }) => (theme.mode === 'dark' ? '#e5e5e5' : '#1f1f1f')};
  font-size: 11px;
  font-weight: 650;
  flex-shrink: 0;
`

/* 칩 안 근거 표시 — 근거 띠에 같은 인물이 또 나오지 않게 여기로 모았다 */
const ChipGround = styled.span<{ $missing?: boolean }>`
  flex-shrink: 0;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: ${({ $missing, theme }) =>
    $missing
      ? theme.mode === 'dark'
        ? '#fbbf24'
        : '#b45309'
      : theme.colors.text.tertiary};
`

const ChipSub = styled.span`
  max-width: 210px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 11.5px;
`

const Card = styled.div`
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(0, 0, 0, 0.42)' : '#ffffff'};
  display: flex;
  flex-direction: column;
  gap: 10px;
`

const CardTitleRow = styled.div`
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 8px;
`

const CardTitle = styled.strong`
  font-size: 14px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const Lifespan = styled.span`
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const Muted = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const Facts = styled.dl`
  margin: 0;
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr);
  gap: 6px 10px;
  line-height: 1.5;

  dt {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }

  dd {
    margin: 0;
    min-width: 0;
    color: ${({ theme }) => theme.colors.text.primary};
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
    word-break: keep-all;
  }
`

const Biography = styled.span`
  /* 넓은 칸에서도 한 줄이 끝없이 길어지지 않게 — 읽기 좋은 길이 */
  max-width: 68ch;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const Tag = styled.span`
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 11px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(245, 158, 11, 0.16)' : '#fef3c7'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#fcd34d' : '#92400e')};
`

const MatchList = styled.div`
  display: flex;
  flex-direction: column;
`

const MatchRow = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 0;

  & + & {
    border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  }
`

const MatchName = styled.span`
  flex: 1;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 8px;

  strong {
    font-size: 13px;
    font-weight: 650;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const OriginalName = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 11.5px;
`

const Unlinked = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const InlineWarn = styled.span`
  color: ${({ theme }) => (theme.mode === 'dark' ? '#fca5a5' : '#b91c1c')};
`

const WarnLine = styled.p`
  margin: 0;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#fcd34d' : '#92400e')};
`

const GenderGroup = styled.span`
  display: inline-flex;
  gap: 4px;
`

const GenderBtn = styled.button<{ $active: boolean }>`
  height: 24px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid
    ${({ $active, theme }) =>
      $active ? theme.colors.primary : theme.colors.border.light};
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.18)'
        : 'rgba(128, 128, 128, 0.08)'
      : 'transparent'};
  color: ${({ $active, theme }) =>
    $active ? activeInk(theme) : theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: ${({ $active }) => ($active ? 650 : 500)};
  cursor: pointer;
`

const LinkBtn = styled.button`
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => activeInk(theme)};
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
`

/* 좁은 칸(참여 인물 열)에서는 안내가 위 줄로 올라가고 버튼은 글자가 꺾이지 않는다 */
const Actions = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
`

const FindExistingRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
`

const ActionHint = styled.span`
  flex: 1 1 240px;
  margin-right: auto;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 11.5px;
`

const buttonBase = css`
  flex: 0 0 auto;
  white-space: nowrap;
  height: 30px;
  padding: 0 12px;
  border-radius: 7px;
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`

const GhostBtn = styled.button`
  ${buttonBase}
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
`

const PrimaryBtn = styled.button`
  ${buttonBase}
  border: 1px solid transparent;
  background: ${({ theme }) => theme.colors.primary};
  color: ${({ theme }) => theme.colors.button.text};
`

const SpinIcon = styled(FiRefreshCw)`
  animation: unmatched-person-spin 0.9s linear infinite;

  @keyframes unmatched-person-spin {
    to {
      transform: rotate(360deg);
    }
  }
`
