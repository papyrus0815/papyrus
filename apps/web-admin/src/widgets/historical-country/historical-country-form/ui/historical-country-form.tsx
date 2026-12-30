import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { FiPlus, FiX } from 'react-icons/fi'
import styled from 'styled-components'
import type {
  HistoricalCountry,
  Era,
  HistoricalEntityKind,
} from '@/entities/historical-country/api'
import type { HistoricalStateType } from '@/shared/api/historical-countries'
import { useHistoricalCountry } from '@/features/historical-country/use-historical-countries.hook'
import { useFormDraft } from '@/shared/lib/use-form-draft'
import {
  type HistoricalCountryFormAssistResponse,
  type SuzerainMembershipRole,
  assistHistoricalCountryForm,
} from '@/shared/api/ai-copilot'
import type { TransitionEventType } from '@/shared/api/historical-countries'
import {
  AiFormAssistPanel,
  AiInlineQuickFillButton,
  AiUndoInlineStrip,
} from '@/shared/ui/ai-form-assist-bar'
import { AlertBox } from '@/shared/ui/alert-box/alert-box'
import { notify } from '@/shared/ui/toast'
import { CountryPicker } from '@/shared/ui/country-picker'
import {
  SearchableSelect,
  type SearchableSelectOption,
} from '@/shared/ui/searchable-select'
import { FormInput, FormTextarea } from '@/shared/ui/form-input/form-input'
import {
  ChoiceChips,
  KitAddButton,
  KitDateRangeColumn,
  KitDateRangeLabel,
  KitDateRangeRow,
  KitRemoveButton,
  KitSelectedItem,
  KitSelectedItems,
} from '@/shared/ui/register-form-kit/register-form-kit'
import { TextareaWithCounterWrap } from '@/shared/ui/textarea-with-counter/textarea-with-counter'
import { ThumbnailUploader } from '@/shared/ui/thumbnail-uploader/thumbnail-uploader'
import { isLikelyRichTextHtml } from '@/shared/lib/rich-text-read-view'
import { RichTextReadView } from '@/shared/ui/rich-text-read-view/rich-text-read-view'
import * as S from '@/widgets/country/country-form/ui/country-form.styles'
import { PeriodDateField } from './period-date-field'

/** 후임 국가 관계 미리보기: [현재] —[이벤트]→ [다음] */
const RelationPreview = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 4px 0 0;
  font-size: 12.5px;
  flex-wrap: wrap;
`

const RelationNode = styled.span<{ $highlight?: boolean }>`
  font-weight: ${({ $highlight }) => ($highlight ? 500 : 400)};
  color: ${({ theme }) => theme.colors.text.primary};
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const RelationArrow = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: ${({ theme }) => theme.colors.text.tertiary};

  .label {
    font-size: 11.5px;
    font-weight: 400;
  }
`

/** 존속 기간 자동 계산 결과 표시 (예: "약 725년 지속") */
const DurationHint = styled.div<{ $invalid?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: 0;
  padding: 0;
  color: ${({ $invalid, theme }) =>
    $invalid ? theme.colors.alert.danger.fg : theme.colors.text.tertiary};
  font-size: 12px;
  font-weight: 400;

  strong {
    font-weight: 600;
    color: ${({ $invalid, theme }) =>
      $invalid ? theme.colors.alert.danger.fg : theme.colors.text.primary};
  }
`

const TRANSITION_EVENT_LABELS: Record<TransitionEventType, string> = {
  FOUNDED: '건국',
  CONQUEST: '정복',
  TREATY: '조약',
  INDEPENDENCE: '독립',
  UNIFICATION: '통일',
  UNION: '합병/연합',
  DISSOLVED: '멸망',
  SUCCESSION: '계승',
  SECULARIZATION: '세속화',
  SPLIT: '분열',
  OTHER: '기타',
}

/**
 * 변천 유형 카테고리화 — 셀렉트에 optgroup으로 표시.
 * - 국가 차원: 새 국가가 탄생/소멸하는 변환
 * - 정권 차원: 같은 영토에서 정권만 교체
 * - 기타: 분류가 모호한 경우
 */
/** 상위국과의 소속 관계 — 상위국은 '뒤를 이은 나라'가 아니라 이 나라가 '안에' 있던 나라다 */
/** 상위국을 후신(다음으로 이어진 국가)에도 둘 수 있는 전환 유형 — 보호국·속국의 병합 */
const SUZERAIN_AS_SUCCESSOR_EVENT_TYPES = new Set<TransitionEventType>([
  'CONQUEST',
  'UNION',
  'TREATY',
])

const SUZERAIN_ROLE_OPTIONS: Array<{
  value: SuzerainMembershipRole
  label: string
  title: string
}> = [
  { value: 'VASSAL_STATE', label: '속국·제후국', title: '공작령·제후국처럼 상위국 안의 정치체' },
  { value: 'PROTECTORATE', label: '보호국', title: '외교·군사를 상위국에 맡긴 나라' },
  { value: 'COLONY', label: '식민지', title: '상위국이 직접 지배한 땅' },
  { value: 'DOMINION', label: '자치령', title: '자치권을 가진 영토' },
  { value: 'CONFEDERATION_MEMBER', label: '연방·연합 구성국', title: '연방·연합을 이루는 나라' },
  { value: 'FOEDERATUS', label: '동맹부족', title: '조약으로 영내에 정착해 군역을 진 집단' },
  {
    value: 'PARTITION',
    label: '분국',
    title: '한 왕국을 왕가 상속으로 나눠 다스린 하위 왕국 (프랑크 왕국의 아우스트라시아·아키텐 분국)',
  },
  { value: 'OTHER', label: '기타', title: '그 밖의 소속 관계' },
]

const TRANSITION_EVENT_GROUPS: Array<{
  label: string
  hint: string
  defaultScope: 'STATE_SUCCESSION' | 'REGIME_CHANGE' | ''
  items: TransitionEventType[]
}> = [
  {
    label: '국가 차원 (주권 단위 변경)',
    hint: '예: 신라 → 고려, 조선 → 대한민국',
    defaultScope: 'STATE_SUCCESSION',
    items: [
      'FOUNDED',
      'INDEPENDENCE',
      'UNIFICATION',
      'UNION',
      'SUCCESSION',
      'SPLIT',
      'CONQUEST',
    ],
  },
  {
    label: '정권 차원 (영토는 그대로, 정권만 교체)',
    hint: '예: 무로마치 막부 → 에도 막부',
    defaultScope: 'REGIME_CHANGE',
    items: ['SECULARIZATION'],
  },
  {
    label: '기타',
    hint: '',
    defaultScope: '',
    items: ['TREATY', 'DISSOLVED', 'OTHER'],
  },
]

/**
 * 역사적 국가 Form 스키마
 */
const historicalCountrySchema = z.object({
  name: z.string().min(1, '국가명(한글)을 입력해주세요'),
  enName: z.string().optional(),
  nameOrigin: z.string().optional(),
  description: z.string().optional(),
  history: z.string().optional(),
  thumbnailUrl: z.string().optional(),
  // 존속 시작
  startEra: z.enum(['BC', 'AD']).optional(),
  startYear: z
    .number()
    .int('정수를 입력해주세요')
    .positive('양수를 입력해주세요')
    .optional()
    .or(z.literal(undefined)),
  startMonth: z
    .number()
    .int('정수를 입력해주세요')
    .min(1, '1~12 사이의 월을 입력해주세요')
    .max(12, '1~12 사이의 월을 입력해주세요')
    .optional()
    .or(z.literal(undefined)),
  startDay: z
    .number()
    .int('정수를 입력해주세요')
    .min(1, '1~31 사이의 일을 입력해주세요')
    .max(31, '1~31 사이의 일을 입력해주세요')
    .optional()
    .or(z.literal(undefined)),
  // 존속 종료
  endEra: z.enum(['BC', 'AD']).optional(),
  endYear: z
    .number()
    .int('정수를 입력해주세요')
    .positive('양수를 입력해주세요')
    .optional()
    .or(z.literal(undefined)),
  endMonth: z
    .number()
    .int('정수를 입력해주세요')
    .min(1, '1~12 사이의 월을 입력해주세요')
    .max(12, '1~12 사이의 월을 입력해주세요')
    .optional()
    .or(z.literal(undefined)),
  endDay: z
    .number()
    .int('정수를 입력해주세요')
    .min(1, '1~31 사이의 일을 입력해주세요')
    .max(31, '1~31 사이의 일을 입력해주세요')
    .optional()
    .or(z.literal(undefined)),
  stateType: z.string().min(1, '국가 형태를 입력해주세요'),
  entityKind: z.enum(['STATE', 'REGIME', 'PERIOD', 'PEOPLE']).optional().nullable(),
  parentModernCountryIds: z.array(z.string()).optional(), // 여러 현대 국가 지원
  parentHistoricalCountryIds: z.array(z.string()).optional(), // 후임 국가 ID 배열
})
.superRefine((data, ctx) => {
  // 시작 < 종료 시점 검증
  if (
    data.startEra &&
    data.startYear != null &&
    data.endEra &&
    data.endYear != null
  ) {
    const startAbs = data.startEra === 'BC' ? -data.startYear : data.startYear
    const endAbs = data.endEra === 'BC' ? -data.endYear : data.endYear
    if (endAbs < startAbs) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endYear'],
        message: '종료 시점이 시작보다 이릅니다',
      })
    }
  }
})

type HistoricalCountryFormData = z.infer<typeof historicalCountrySchema>

interface ModernCountryOption {
  id: string
  name: string
}

interface HistoricalCountryOption {
  id: string
  name: string
  /** 존속 기간 — 드롭다운에서 동명 국가를 가려 보도록 보조 표기 */
  startEra?: Era | null
  startYear?: number | null
  endEra?: Era | null
  endYear?: number | null
}

/** 'BC 57 – 935' 꼴의 존속 기간 표기. 시작·끝 모두 없으면 undefined */
function formatOptionPeriod(option: HistoricalCountryOption): string | undefined {
  const formatPoint = (era?: Era | null, year?: number | null) =>
    year == null ? '' : era === 'BC' ? `BC ${year}` : String(year)
  const start = formatPoint(option.startEra, option.startYear)
  const end = formatPoint(option.endEra, option.endYear)
  if (!start && !end) return undefined
  return `${start || '?'} – ${end || '?'}`
}

interface HistoricalCountryFormProps {
  editing: HistoricalCountry | null
  /** 신규 생성 시 미리 채울 국가명(사건 미등록 참여국 등에서 진입 시) */
  initialName?: string
  /** 등록 모달에서 "막부" 선택 시 폼에 미리 채울 값 */
  initialPreset?: { stateType: 'SHOGUNATE'; entityKind: 'REGIME' }
  modernCountries: ModernCountryOption[]
  /** 후임으로 선택 가능한 역사적 국가 목록 (편집 중인 자신 제외해 전달) */
  historicalCountries?: HistoricalCountryOption[]
  onClose: () => void
  onSave: (
    // 건국·멸망 배경은 개요 카드 소유 — 폼 저장이 싣지 않는다(undefined=그대로)
    data: Omit<
      HistoricalCountry,
      'id' | 'createdAt' | 'updatedAt' | 'foundingNote' | 'dissolutionNote'
    > & {
      id?: string
      parentModernCountryIds?: string[]
      parentHistoricalCountryIds?: string[]
      transitionEventType?: TransitionEventType
      transitionScope?: 'STATE_SUCCESSION' | 'REGIME_CHANGE' | null
      /** 상위국(종주국) — 신규 등록 때만. 저장 뒤 소속 관계로 잇는다(후임이 아니다) */
      suzerain?: { historicalCountryId: string; role: SuzerainMembershipRole } | null
    },
  ) => Promise<void>
  /** RHF dirty 상태 변경 콜백 — 모달 close 가드 */
  onDirtyChange?: (isDirty: boolean) => void
  /** RHF 값 변경 콜백 — 모달 헤더 인디케이터 갱신 */
  onValuesChange?: (values: Partial<HistoricalCountryFormData>) => void
  aiPanelOpen?: boolean
  onAiPanelOpenChange?: (next: boolean) => void
  onAiLoadingChange?: (loading: boolean) => void
  /** 사건 미등록 후보 등에서 이미 받아 둔 AI 초안(있으면 재호출 없이 즉시 채움) */
  initialAiDraft?: HistoricalCountryFormAssistResponse | null
  /** 열리자마자 initialName(+ aiContextHint)으로 AI 초안을 자동 실행할지 여부 */
  autoRunAi?: boolean
  /** 사건명 등 AI 프롬프트에 함께 실을 문맥 */
  aiContextHint?: string
}

/**
 * 역사적 국가 Form 컴포넌트
 */
// 국가 형태 옵션 (라벨 + 설명만, 이모지 없음) — 칩 묶음(category)별로 표시
type StateTypeCategoryKey = 'monarchy' | 'republic' | 'regime' | 'tribal' | 'other'

interface StateTypeOption {
  value: string
  label: string
  desc: string
  category: StateTypeCategoryKey
}

interface StateTypeCategory {
  key: StateTypeCategoryKey
  label: string
}

const STATE_TYPE_OPTIONS: StateTypeOption[] = [
  // ─ 군주제·제국
  { value: 'EMPIRE', label: '제국', desc: '황제가 통치하는 국가', category: 'monarchy' },
  { value: 'KINGDOM', label: '왕국', desc: '왕이 통치하는 국가', category: 'monarchy' },
  { value: 'DYNASTY', label: '왕조', desc: '세습적 왕가가 통치하는 국가', category: 'monarchy' },
  { value: 'PRINCIPALITY', label: '공국', desc: '공작이 통치하는 국가', category: 'monarchy' },
  { value: 'ELECTORATE', label: '선제후국', desc: '황제 선출권을 가진 제후의 영토', category: 'monarchy' },
  { value: 'MARGRAVIATE', label: '변경백령', desc: '변경백이 다스리는 변경 지대의 영토', category: 'monarchy' },
  { value: 'CALIPHATE', label: '칼리프국', desc: '이슬람 지도자가 통치하는 국가', category: 'monarchy' },
  { value: 'SULTANATE', label: '술탄국', desc: '술탄이 통치하는 국가', category: 'monarchy' },
  { value: 'PERSONAL_UNION', label: '동군연합', desc: '같은 군주 아래 여러 정치체가 연합', category: 'monarchy' },
  // ─ 공화제·연방
  { value: 'REPUBLIC', label: '공화국', desc: '선출된 대표가 통치하는 국가', category: 'republic' },
  { value: 'FEDERATION', label: '연방', desc: '여러 국가의 연합체', category: 'republic' },
  { value: 'CONFEDERATION', label: '연합', desc: '느슨한 형태의 국가 연합', category: 'republic' },
  { value: 'CITY_STATE', label: '도시국가', desc: '독립적인 도시 형태의 국가', category: 'republic' },
  { value: 'THEOCRACY', label: '신정 국가', desc: '종교 지도자가 통치하는 국가', category: 'republic' },
  // ─ 정권·세습 (영토는 동일, 통치체만 변경)
  { value: 'SHOGUNATE', label: '막부', desc: '쇼군이 실권을 가진 군정 (무로마치·에도 막부 등)', category: 'regime' },
  { value: 'HEREDITARY', label: '세습', desc: '세습적 통치가 이어지는 정치체', category: 'regime' },
  // ─ 부족·유목
  { value: 'KHANATE', label: '칸국', desc: '칸이 통치하는 유목 국가', category: 'tribal' },
  { value: 'NOMADIC_EMPIRE', label: '유목 제국', desc: '유목민이 세운 제국', category: 'tribal' },
  { value: 'TRIBAL_STATE', label: '부족 국가/연합', desc: '부족 또는 부족 연맹', category: 'tribal' },
  // ─ 기타
  { value: 'OTHER', label: '기타', desc: '기타 국가 형태', category: 'other' },
]

const STATE_TYPE_CATEGORIES: StateTypeCategory[] = [
  { key: 'monarchy', label: '군주제·제국' },
  { key: 'republic', label: '공화제·연방' },
  { key: 'regime', label: '정권·군정' },
  { key: 'tribal', label: '부족·유목' },
  { key: 'other', label: '기타' },
]

/**
 * 역사적 단위 분류 — 주권 국가 / 정권·군정 / 시대 / 집단.
 * 라디오 카드로 표시. 라벨 + 예시 (아이콘 없음, 미니멀 텍스트).
 */
const ENTITY_KIND_OPTIONS: {
  value: 'STATE' | 'REGIME' | 'PERIOD' | 'PEOPLE'
  label: string
  example: string
}[] = [
  { value: 'STATE', label: '주권 국가', example: '신성로마, 프로이센' },
  { value: 'REGIME', label: '정권·군정', example: '무로마치·에도 막부' },
  { value: 'PERIOD', label: '시대', example: '메이지·다이쇼' },
  { value: 'PEOPLE', label: '집단', example: '이동기 고트·프랑크족' },
]

export function HistoricalCountryForm({
  editing,
  initialName,
  initialPreset,
  modernCountries,
  historicalCountries = [],
  onClose,
  onSave,
  onDirtyChange,
  onValuesChange,
  aiPanelOpen = false,
  onAiPanelOpenChange,
  onAiLoadingChange,
  initialAiDraft = null,
  autoRunAi = false,
  aiContextHint,
}: HistoricalCountryFormProps) {
  const [aiLoading, setAiLoading] = useState(false)
  const [aiOverwrite, setAiOverwrite] = useState(false)
  const [aiLastSummary, setAiLastSummary] = useState<string | null>(null)
  const [aiErrorMessage, setAiErrorMessage] = useState<string | null>(null)
  const [aiDiagnostics, setAiDiagnostics] = useState<string[]>([])
  const [aiUndoSnapshot, setAiUndoSnapshot] = useState<{
    values: HistoricalCountryFormData
    selectedModern: string[]
    selectedSuccessorHist: string[]
    suzerain: { id: string | null; role: SuzerainMembershipRole }
    scope: 'STATE_SUCCESSION' | 'REGIME_CHANGE' | ''
    transitionType: TransitionEventType
  } | null>(null)
  // ==================== 상태 관리 ====================

  /** 썸네일 이미지 미리보기 URL (ThumbnailUploader가 업로드·진행률·삭제 모두 처리) */
  const [thumbnailPreview, setThumbnailPreview] = useState<string>('')

  /** 현대 국가 선택 모달 표시 여부 */
  const [showModernCountryModal, setShowModernCountryModal] = useState(false)

  // 시점은 인라인 EraDateInline으로 직접 입력 (모달 제거됨)

  /** 선택된 현대 국가 ID 배열 (신성로마제국 같은 다중 국가 지원) */
  const [selectedModernCountries, setSelectedModernCountries] = useState<
    string[]
  >([])

  /** 선택된 후임 국가 ID 배열 */
  const [selectedParentHistoricalIds, setSelectedParentHistoricalIds] =
    useState<string[]>([])

  /** 고른 순서대로의 '다음으로 이어진 국가' — 칩·관계 미리보기가 같이 쓴다 */
  const selectedSuccessorCountries = useMemo(
    () =>
      selectedParentHistoricalIds
        .map((id) => historicalCountries.find((country) => country.id === id))
        .filter((country): country is HistoricalCountryOption => Boolean(country)),
    [historicalCountries, selectedParentHistoricalIds],
  )

  /** '다음으로 이어진 국가' 드롭다운 후보 — 이미 고른 나라는 빼고 이름순 */
  const successorOptions = useMemo<SearchableSelectOption[]>(
    () =>
      historicalCountries
        .filter((country) => !selectedParentHistoricalIds.includes(country.id))
        .sort((left, right) => left.name.localeCompare(right.name, 'ko'))
        .map((country) => ({
          value: country.id,
          label: country.name,
          meta: formatOptionPeriod(country),
        })),
    [historicalCountries, selectedParentHistoricalIds],
  )

  /** 후임 설정 시 변천 유형 (날짜는 후임 국가의 존속 시작 시점 참조) */
  const [transitionEventType, setTransitionEventType] =
    useState<TransitionEventType>('SUCCESSION')
  /** 후임 설정 시 전환 성격: 국가 교체 vs 정권 교체 */
  const [transitionScope, setTransitionScope] = useState<'STATE_SUCCESSION' | 'REGIME_CHANGE' | ''>('')
  /** 상위국(종주국) — 이 나라가 존속 내내 '안에' 있던 나라(신규 등록 때만, 저장 뒤 소속으로 잇는다) */
  const [suzerainId, setSuzerainId] = useState<string | null>(null)
  const [suzerainRole, setSuzerainRole] = useState<SuzerainMembershipRole>('VASSAL_STATE')
  const [showSuzerainModal, setShowSuzerainModal] = useState(false)
  /** 리치 텍스트로 저장된 description을 일반 텍스트로 강제 편집할지 여부 */
  const [forcePlainDescriptionEdit, setForcePlainDescriptionEdit] = useState(false)

  /** 수정 시 상세 API로 시작/종료 시점 등 전체 필드 확실히 로드 */
  const { data: editingDetail } = useHistoricalCountry(editing?.id)

  // 수정 모드에서는 상세 API 응답 우선 사용 (시작/종료 시점이 목록 응답에 없을 수 있음)
  const formSource =
    editing?.id && editingDetail ? editingDetail : editing

  // ==================== Form Hook 설정 ====================

  /**
   * React Hook Form 설정
   * - Zod 스키마로 유효성 검증
   * - 모든 이벤트에서 실시간 검증 (onChange, onBlur)
   */
  const {
    register,
    handleSubmit,
    formState: { errors, isValid, isSubmitting, isDirty },
    reset,
    setValue,
    watch,
  } = useForm<HistoricalCountryFormData>({
    resolver: zodResolver(historicalCountrySchema),
    mode: 'onTouched', // 한번 만진 필드만 검증 (첫 진입부터 빨간색 방지)
    reValidateMode: 'onChange',
    criteriaMode: 'all',
  })

  // dirty 변경 → 외부 모달의 close 가드에 알림
  const onDirtyChangeRef = useRef(onDirtyChange)
  onDirtyChangeRef.current = onDirtyChange
  useEffect(() => {
    onDirtyChangeRef.current?.(isDirty)
  }, [isDirty])

  // 값 변경 → 외부 모달 헤더 인디케이터 갱신
  const onValuesChangeRef = useRef(onValuesChange)
  onValuesChangeRef.current = onValuesChange
  useEffect(() => {
    if (!onValuesChangeRef.current) return
    const sub = watch((values) => {
      onValuesChangeRef.current?.(values as Partial<HistoricalCountryFormData>)
    })
    return () => sub.unsubscribe()
  }, [watch])

  // ==================== useEffect 훅 ====================

  /**
   * formSource(editing 또는 상세 API 응답)가 바뀔 때마다 폼 초기화
   * - 수정 모드: 상세 API 우선 사용해 시작/종료 시점까지 확실히 채움
   * - 생성 모드: 빈 값으로 초기화
   */
  const editingKey = editing ? (editing.id ?? '__create__') : null
  const editSource = editing?.id ? formSource : null
  useEffect(() => {
    if (editing) {
      if (editing.id) {
        // 수정 모드: formSource(상세 API 응답 우선)로 폼 채우기
        const raw = formSource as HistoricalCountry & {
          parentModernCountryIds?: string[]
          parentHistoricalCountryIds?: string[]
          transitionEventType?: TransitionEventType
          transitionScope?: 'STATE_SUCCESSION' | 'REGIME_CHANGE' | null
        }
        const parentIds = raw?.parentModernCountryIds ?? []
        const parentHistIds = raw?.parentHistoricalCountryIds ?? []
        const num = (numVal: number | null | undefined) =>
          numVal !== null && numVal !== undefined ? numVal : undefined
        reset({
          name: (raw?.name ?? editing.name) || '',
          enName: (raw?.enName ?? editing.enName) || '',
          nameOrigin: (raw?.nameOrigin ?? editing.nameOrigin) || '',
          description: (raw?.description ?? editing.description) || '',
          history: (raw?.history ?? editing.history) || '',
          thumbnailUrl: (raw?.thumbnailUrl ?? editing.thumbnailUrl) || '',
          startEra: raw?.startEra ?? undefined,
          startYear: num(raw?.startYear),
          startMonth: num(raw?.startMonth),
          startDay: num(raw?.startDay),
          endEra: raw?.endEra ?? undefined,
          endYear: num(raw?.endYear),
          endMonth: num(raw?.endMonth),
          endDay: num(raw?.endDay),
          stateType: (raw?.stateType ?? editing.stateType) || '',
          entityKind: (raw?.entityKind ?? editing.entityKind) ?? undefined,
          parentModernCountryIds: parentIds,
          parentHistoricalCountryIds: parentHistIds,
        })
        setThumbnailPreview((raw?.thumbnailUrl ?? editing.thumbnailUrl) || '')
        setSelectedModernCountries(parentIds)
        setSelectedParentHistoricalIds(parentHistIds)
        setTransitionEventType(raw?.transitionEventType ?? 'SUCCESSION')
        setTransitionScope(raw?.transitionScope ?? '')
        setForcePlainDescriptionEdit(false)
      } else {
        // 생성 모드: 빈 값으로 초기화 (막부 등록 시 initialPreset, 외부 진입 시 initialName 미리 채움)
        reset({
          name: initialName?.trim() ?? '',
          enName: '',
          nameOrigin: '',
          description: '',
          history: '',
          thumbnailUrl: '',
          startEra: undefined,
          startYear: undefined,
          startMonth: undefined,
          startDay: undefined,
          endEra: undefined,
          endYear: undefined,
          endMonth: undefined,
          endDay: undefined,
          stateType: initialPreset?.stateType ?? '',
          entityKind: initialPreset?.entityKind ?? undefined,
          parentModernCountryIds: [],
          parentHistoricalCountryIds: [],
        })
        setThumbnailPreview('')
        setSelectedModernCountries([])
        setSelectedParentHistoricalIds([])
        setTransitionEventType('SUCCESSION')
        setTransitionScope('')
        setSuzerainId(null)
        setSuzerainRole('VASSAL_STATE')
        setForcePlainDescriptionEdit(false)
      }
    }
    // 의존성은 **정체성**만 — 편집 대상 id(신규는 고정 키)와 수정 모드의 서버 원본.
    // `editing` 객체 참조에 걸면 호출부가 렌더마다 `{}`를 새로 넘길 때 타이핑할 때마다
    // reset()이 돌아 입력이 지워진다.
  }, [
    editingKey,
    editSource,
    reset,
    initialName,
    initialPreset?.stateType,
    initialPreset?.entityKind,
  ])

  // create 모드 자동 저장 (localStorage draft) — 위 초기화 effect **뒤에** 둔다. effect는
  // 선언 순서대로 돌므로, 앞에 있으면 복원한 draft를 빈 값 reset이 곧바로 덮어썼다.
  // 외부에서 특정 국가명(initialName)으로 연 경우에는 무관한 이전 임시 저장본을 덮어쓰지 않는다.
  const watchedAll = watch()
  const isCreateMode = !editing?.id
  const { clear: clearDraft } = useFormDraft({
    key: 'historical-country-create',
    enabled:
      isCreateMode &&
      !initialName?.trim() &&
      !initialAiDraft &&
      !autoRunAi,
    values: watchedAll,
    onRestore: (data) => {
      reset(data)
      if (data.thumbnailUrl) setThumbnailPreview(data.thumbnailUrl)
    },
  })


  // ==================== 이벤트 핸들러 ====================

  /**
   * 폼 제출 핸들러
   * - 데이터를 API 형식에 맞게 변환
   * - 수정 모드인 경우 id 포함
   * - 저장 성공 후 폼 초기화 및 닫기
   */
  const onSubmit = async (data: HistoricalCountryFormData) => {
    // 상위국을 후신에도 넣는 것은 보호국·속국이 그 상위국에 병합된 경우(대한제국 → 일본 제국)뿐이다.
    // 그 밖의 유형(멸망·계승 등)이면 상위국 안의 공작령이 직할로 끝난 것을 계승으로 잘못 적는 것이라
    // 저장을 막는다 — 서버 검사는 소속이 계승보다 나중에 생기는 신규 등록에서는 이를 잡지 못한다.
    if (
      !editing?.id &&
      suzerainId &&
      selectedParentHistoricalIds.includes(suzerainId) &&
      !SUZERAIN_AS_SUCCESSOR_EVENT_TYPES.has(transitionEventType)
    ) {
      notify.error(
        '상위국이 다음으로 이어진 국가에도 들어 있습니다 — 병합됐다면 전환 유형을 정복·합병·조약으로 고르고, 아니면 다음으로 이어진 국가에서 빼 주세요.',
      )
      return
    }
    // API 페이로드 구성
    // 건국·멸망 배경(foundingNote·dissolutionNote)은 개요 탭 카드가 소유한다 — 폼이 null을
    // 실어 보내면 폼 저장 한 번에 써 둔 배경이 지워진다. 타입에서 빼 아예 싣지 않는다(undefined=그대로).
    const payload: Omit<
      HistoricalCountry,
      'id' | 'createdAt' | 'updatedAt' | 'foundingNote' | 'dissolutionNote'
    > & {
      id?: string
      parentModernCountryIds?: string[]
      /** 변천 전환 성격 — 후임 역사 국가 연결 시에만 포함 */
      transitionScope?: 'STATE_SUCCESSION' | 'REGIME_CHANGE'
    } = {
      name: data.name,
      // RHF 기본값이 ''라 빈 입력은 null로 정규화 (빈 문자열 저장 방지)
      enName: data.enName?.trim() || null,
      nameOrigin: data.nameOrigin || null,
      description: data.description || null,
      history: data.history || null,
      thumbnailUrl: data.thumbnailUrl || null,
      // 존속 시작 날짜
      startEra: data.startEra || null,
      startYear: data.startYear || null,
      startMonth: data.startMonth || null,
      startDay: data.startDay || null,
      // 존속 종료 날짜
      endEra: data.endEra || null,
      endYear: data.endYear || null,
      endMonth: data.endMonth || null,
      endDay: data.endDay || null,
      stateType: data.stateType as HistoricalStateType,
      entityKind: data.entityKind ?? null,
    }

    // 수정 모드인 경우 id 추가
    const isEditMode = !!editing?.id
    if (isEditMode) {
      payload.id = editing!.id
    }

    // 연결된 현대 국가 (F10): 수정 모드에서는 길이와 무관하게 항상 전송한다.
    // 마지막 칩까지 지운 빈 배열도 서버에 도달해야 '전체 해제'가 반영된다
    // (서버는 parentModernCountryIds가 오면 deleteMany→createMany 전량 재작성 지원).
    // 생성 모드에서는 빈 배열이면 생략(기존 동작 유지).
    if (isEditMode || selectedModernCountries.length > 0) {
      payload.parentModernCountryIds = selectedModernCountries
    }
    // 후임 역사 국가 (F10/F11): 수정 모드에서는 빈 배열도 항상 전송해 마지막 후임 해제가
    // 반영되게 한다. 서버는 diff 기반(추가/삭제분만)으로 반영하므로 후임 집합이 그대로면
    // 기존 계승 행의 eventType·transitionScope는 보존되고, 여기서 고른 유형은 새로 추가된
    // 후임에만 적용된다.
    if (isEditMode || selectedParentHistoricalIds.length > 0) {
      payload.parentHistoricalCountryIds = selectedParentHistoricalIds
      payload.transitionEventType = transitionEventType
      payload.transitionScope = transitionScope || undefined
    }
    // 상위국은 후임과 다른 관계 — 신규 등록일 때만 저장 뒤 소속(Membership)으로 잇는다
    const suzerainPayload =
      !isEditMode && suzerainId
        ? { historicalCountryId: suzerainId, role: suzerainRole }
        : null

    // 저장 및 폼 초기화 (성공 시에만 초안 삭제·폼 리셋·모달 닫기)
    try {
      await onSave({ ...payload, suzerain: suzerainPayload })
      clearDraft()
      reset()
      setThumbnailPreview('')
      setSelectedModernCountries([])
      setSelectedParentHistoricalIds([])
      setTransitionEventType('SUCCESSION')
      setSuzerainId(null)
      onClose()
    } catch {
      // 저장 실패 시 입력값과 초안(localStorage)을 유지한 채 모달을 열어 둔다
    }
  }

  /**
   * 폼 닫기 핸들러
   * - 모든 상태 초기화 후 부모 컴포넌트의 onClose 호출
   */
  const handleClose = () => {
    reset()
    setThumbnailPreview('')
    setSelectedModernCountries([])
    setSelectedParentHistoricalIds([])
    setTransitionEventType('SUCCESSION')
    setSuzerainId(null)
    onClose()
  }

  // ==================== Helper 함수 ====================

  /** 선택된 국가 형태 값 */
  const selectedStateType = watch('stateType')
  /** 선택된 정치체 성격 (REGIME일 때 국가 형태 막부 권장 힌트 표시) */
  const selectedEntityKind = watch('entityKind')
  const watchedName = watch('name') ?? ''

  const setAiLoadingSync = (next: boolean) => {
    setAiLoading(next)
    onAiLoadingChange?.(next)
  }

  const handleUndoHistAi = () => {
    if (!aiUndoSnapshot) return
    reset(aiUndoSnapshot.values, { keepDirty: true })
    setSelectedModernCountries(aiUndoSnapshot.selectedModern)
    setSelectedParentHistoricalIds(aiUndoSnapshot.selectedSuccessorHist)
    setTransitionEventType(aiUndoSnapshot.transitionType)
    setTransitionScope(aiUndoSnapshot.scope)
    setSuzerainId(aiUndoSnapshot.suzerain.id)
    setSuzerainRole(aiUndoSnapshot.suzerain.role)
    setAiUndoSnapshot(null)
    setAiLastSummary(null)
    notify.info('AI 역사국가 초안 적용 전 상태로 되돌렸습니다.')
  }

  const applyHistoricalCountryAiDraft = (
    res: HistoricalCountryFormAssistResponse,
    options?: { keepExisting?: boolean; fromPreloaded?: boolean },
  ) => {
    setAiDiagnostics(res.diagnostics ?? [])
    setAiUndoSnapshot({
      values: { ...watchedAll },
      selectedModern: [...selectedModernCountries],
      selectedSuccessorHist: [...selectedParentHistoricalIds],
      suzerain: { id: suzerainId, role: suzerainRole },
      scope: transitionScope,
      transitionType: transitionEventType,
    })

    const shouldOverwrite = options?.keepExisting
      ? false
      : options?.fromPreloaded
        ? true
        : aiOverwrite
    let filled = 0

    if (res.name && (shouldOverwrite || !watchedAll.name?.trim())) {
      setValue('name', res.name, { shouldValidate: true, shouldDirty: true })
      filled += 1
    }
    if (res.enName && (shouldOverwrite || !watchedAll.enName?.trim())) {
      setValue('enName', res.enName, {
        shouldValidate: true,
        shouldDirty: true,
      })
      filled += 1
    }
    if (res.stateType && (shouldOverwrite || !watchedAll.stateType)) {
      setValue('stateType', res.stateType, {
        shouldValidate: true,
        shouldDirty: true,
      })
      filled += 1
    }
    if (res.entityKind && (shouldOverwrite || !watchedAll.entityKind)) {
      setValue('entityKind', res.entityKind, {
        shouldValidate: true,
        shouldDirty: true,
      })
      filled += 1
    }
    if (res.start.year != null && (shouldOverwrite || !watchedAll.startYear)) {
      setValue('startEra', res.start.era, { shouldDirty: true })
      setValue('startYear', res.start.year, {
        shouldValidate: true,
        shouldDirty: true,
      })
      setValue('startMonth', res.start.month ?? undefined, {
        shouldDirty: true,
      })
      setValue('startDay', res.start.day ?? undefined, { shouldDirty: true })
      filled += 1
    }
    if (
      !res.isOngoing &&
      res.end.year != null &&
      (shouldOverwrite || !watchedAll.endYear)
    ) {
      setValue('endEra', res.end.era, { shouldDirty: true })
      setValue('endYear', res.end.year, {
        shouldValidate: true,
        shouldDirty: true,
      })
      setValue('endMonth', res.end.month ?? undefined, { shouldDirty: true })
      setValue('endDay', res.end.day ?? undefined, { shouldDirty: true })
      filled += 1
    }
    if (
      res.nameOrigin &&
      (shouldOverwrite || !watchedAll.nameOrigin?.trim())
    ) {
      setValue('nameOrigin', res.nameOrigin, { shouldDirty: true })
      filled += 1
    }
    if (
      res.description &&
      (shouldOverwrite || !watchedAll.description?.trim())
    ) {
      setValue('description', res.description, { shouldDirty: true })
      setForcePlainDescriptionEdit(true)
      filled += 1
    }
    if (res.history && (shouldOverwrite || !watchedAll.history?.trim())) {
      setValue('history', res.history, { shouldDirty: true })
      filled += 1
    }

    if (res.matchedModernCountries.length > 0) {
      const validModIds = res.matchedModernCountries
        .map((modernMatch) => modernMatch.id)
        .filter((id) => modernCountries.some((opt) => opt.id === id))
      if (
        validModIds.length > 0 &&
        (shouldOverwrite || selectedModernCountries.length === 0)
      ) {
        setSelectedModernCountries(validModIds)
        setValue('parentModernCountryIds', validModIds, {
          shouldDirty: true,
        })
        filled += 1
      }
    }

    if (res.matchedSuccessorHistoricalCountries.length > 0) {
      const validHistIds = res.matchedSuccessorHistoricalCountries
        .map((histMatch) => histMatch.id)
        .filter((id) => historicalCountries.some((opt) => opt.id === id))
      if (
        validHistIds.length > 0 &&
        (shouldOverwrite || selectedParentHistoricalIds.length === 0)
      ) {
        setSelectedParentHistoricalIds(validHistIds)
        setValue('parentHistoricalCountryIds', validHistIds, {
          shouldDirty: true,
        })
        setTransitionEventType(res.transitionEventType)
        if (res.transitionScope) setTransitionScope(res.transitionScope)
        filled += 1
      }
    }

    const aiSuzerain = res.matchedSuzerainHistoricalCountry
    if (
      isCreateMode &&
      aiSuzerain &&
      historicalCountries.some((opt) => opt.id === aiSuzerain.id) &&
      (shouldOverwrite || !suzerainId)
    ) {
      setSuzerainId(aiSuzerain.id)
      setSuzerainRole(res.suzerainRole ?? 'VASSAL_STATE')
      filled += 1
    }

    const summaryMsg = options?.fromPreloaded
      ? `사전 AI 초안 ${filled}개 항목 반영됨`
      : `${filled}개 항목 채움 (${(res.latencyMs / 1000).toFixed(1)}초)`
    if (res.errorDetail) {
      setAiErrorMessage(res.fallbackNotice || res.errorDetail)
      onAiPanelOpenChange?.(true)
      if (!options?.fromPreloaded) {
        notify.error(res.fallbackNotice || res.errorDetail)
      }
    } else {
      setAiLastSummary(summaryMsg)
      onAiPanelOpenChange?.(Boolean(res.duplicateOf))
      if (!options?.fromPreloaded) {
        notify.success(`AI 역사국가 초안 반영 완료 (${summaryMsg})`)
        if (res.duplicateOf) {
          notify.warning(
            `이미 등록된 역사 국가 ‘${res.duplicateOf.name}’과(와) 같은 나라일 수 있습니다.`,
          )
        }
      }
    }
  }

  const runHistoricalCountryAiAssist = async (
    promptOrText: string,
    preferredModel?: string,
    options?: { keepExisting?: boolean },
  ) => {
    const trimmed = promptOrText.trim()
    if (!trimmed || aiLoading) return
    setAiLoadingSync(true)
    setAiErrorMessage(null)
    try {
      const res = await assistHistoricalCountryForm({
        promptOrText: trimmed,
        currentName: watchedName.trim() || undefined,
        editingHistoricalCountryId: editing?.id,
        preferredModel,
      })
      applyHistoricalCountryAiDraft(res, options)
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'AI 역사국가 초안 생성에 실패했습니다.'
      setAiErrorMessage(msg)
      setAiDiagnostics([msg])
      onAiPanelOpenChange?.(true)
      notify.error(msg)
    } finally {
      setAiLoadingSync(false)
    }
  }

  const autoAiSeedKeyRef = useRef<string | null>(null)
  useEffect(() => {
    if (!editing || editing.id) {
      autoAiSeedKeyRef.current = null
      return
    }
    if (initialAiDraft) {
      const draftKey = `draft:${initialName ?? ''}:${initialAiDraft.name ?? ''}`
      if (autoAiSeedKeyRef.current === draftKey) return
      autoAiSeedKeyRef.current = draftKey
      applyHistoricalCountryAiDraft(initialAiDraft, { fromPreloaded: true })
      return
    }
    if (autoRunAi && initialName?.trim()) {
      const seedName = initialName.trim()
      const autoKey = `auto:${seedName}:${aiContextHint ?? ''}`
      if (autoAiSeedKeyRef.current === autoKey) return
      autoAiSeedKeyRef.current = autoKey
      const promptWithContext = aiContextHint?.trim()
        ? `${seedName} (${aiContextHint.trim()})`
        : seedName
      void runHistoricalCountryAiAssist(promptWithContext, undefined, {
        keepExisting: true,
      })
    }
  }, [editingKey, initialAiDraft, autoRunAi, initialName, aiContextHint])

  // ==================== 조기 반환 ====================

  /** editing이 null이면 렌더링하지 않음 */

  if (!editing) {
    return null
  }

  // ==================== JSX 렌더링 ====================

  // 탭 제거 — 모든 섹션 항상 표시 (좌측 인덱스로 점프)

  const formBody = (
    <>
      <AiFormAssistPanel
        isOpen={aiPanelOpen}
        loading={aiLoading}
        title="AI 역사국가 초안 도우미"
        subtitle="역사적 국가·칸국·공국·막부 명칭이나 사료 원문을 넣으면 정체·존속 연대·국호 유래·연결 현대국가를 채웁니다."
        placeholder="예: 하자르 카간국, 트란실바니아 공국, 카스티야 왕국, 에도 막부, 발해..."
        examples={[
          { label: '하자르 카간국', value: '하자르 카간국' },
          { label: '트란실바니아 공국', value: '트란실바니아 공국' },
          { label: '카스티야 왕국', value: '카스티야 왕국' },
        ]}
        initialSeedText={watchedName}
        overwriteExisting={aiOverwrite}
        onOverwriteChange={setAiOverwrite}
        onRun={(promptText, modelId) => {
          void runHistoricalCountryAiAssist(promptText, modelId)
        }}
        onClose={() => onAiPanelOpenChange?.(false)}
        lastSummaryNote={aiLastSummary}
        errorMessage={aiErrorMessage}
        diagnosticNotes={aiDiagnostics}
        onUndo={aiUndoSnapshot ? handleUndoHistAi : undefined}
      />
      {!aiPanelOpen && aiLastSummary && aiUndoSnapshot && (
        <AiUndoInlineStrip
          summaryNote={aiLastSummary}
          onUndo={handleUndoHistAi}
          onDismiss={() => setAiLastSummary(null)}
        />
      )}
      {/* ─── 기본 정보 ─── */}
      <S.FormSection data-form-section="basic">
        <S.FormSectionHeader>
          <div>
            <S.FormSectionTitle>기본 정보</S.FormSectionTitle>
          </div>
        </S.FormSectionHeader>

        {/* 대표 이미지 — 미니멀 정사각형 96px */}
        <S.FormField data-field="thumbnail">
          <S.FormLabel htmlFor="thumbnail-upload">
            대표 이미지<S.OptionalTag>(선택)</S.OptionalTag>
          </S.FormLabel>
          <ThumbnailUploader
            value={thumbnailPreview}
            category="countries"
            inputId="thumbnail-upload"
            alt="역사적 국가 대표 이미지 미리보기"
            onChange={(url) => {
              setThumbnailPreview(url)
              setValue('thumbnailUrl', url, { shouldValidate: true })
            }}
          />
          <input type="hidden" {...register('thumbnailUrl')} />
        </S.FormField>

        {/* 국가명 */}
        <S.FormField>
          <S.FormLabel htmlFor="name">
            국가명 <S.RequiredStar>*</S.RequiredStar>
          </S.FormLabel>
          <FormInput
            id="name"
            type="text"
            placeholder="조선"
            {...register('name')}
            $error={!!errors.name}
          />
          {errors.name && (
            <S.ErrorMessage>{errors.name.message}</S.ErrorMessage>
          )}
          <AiInlineQuickFillButton
            visible={
              !aiPanelOpen &&
              watchedName.trim().length >= 2 &&
              (!selectedStateType || !watchedAll.startYear)
            }
            loading={aiLoading}
            subjectLabel={watchedName.trim()}
            onClick={() => {
              void runHistoricalCountryAiAssist(watchedName.trim(), undefined, {
                keepExisting: true,
              })
            }}
          />
        </S.FormField>

        <S.FormField>
          <S.FormLabel htmlFor="enName">
            영문 표기<S.OptionalTag>(선택)</S.OptionalTag>
          </S.FormLabel>
          <FormInput
            id="enName"
            type="text"
            placeholder="Joseon Dynasty"
            {...register('enName')}
            $error={!!errors.enName}
          />
          {errors.enName && (
            <S.ErrorMessage>{errors.enName.message}</S.ErrorMessage>
          )}
        </S.FormField>

        {/* 국가 형태 — 사건 등록 폼 카테고리처럼 칩을 바로 고른다(예전: 버튼 → 목록 모달) */}
        <S.FormField>
          <S.FormLabel htmlFor="stateType">
            국가 형태<S.RequiredStar>*</S.RequiredStar>
          </S.FormLabel>
          <ChoiceChips
            ariaLabel="국가 형태"
            jumpTarget="stateType"
            value={selectedStateType}
            error={!!errors.stateType}
            onChange={(next) =>
              setValue('stateType', next, {
                shouldValidate: true,
                shouldDirty: true,
              })
            }
            groups={STATE_TYPE_CATEGORIES.map((category) => ({
              label: category.label,
              options: STATE_TYPE_OPTIONS.filter(
                (option) => option.category === category.key,
              ).map((option) => ({
                value: option.value,
                label: option.label,
                title: option.desc,
              })),
            }))}
          />
          <input type="hidden" {...register('stateType')} />
          {selectedEntityKind === 'REGIME' && (
            <AlertBox variant="warning">
              정권·군정인 경우 국가 형태에 <strong>막부</strong>를 선택하는
              것을 권장합니다.
            </AlertBox>
          )}
          {errors.stateType && (
            <S.ErrorMessage>{errors.stateType.message}</S.ErrorMessage>
          )}
          <S.FormHelp>
            {STATE_TYPE_OPTIONS.find((option) => option.value === selectedStateType)
              ?.desc ?? '국가의 통치 형태를 선택하세요'}
          </S.FormHelp>
        </S.FormField>

        {/* 역사적 단위 분류 */}
        <S.FormField>
          <S.FormLabel>
            역사적 단위 분류<S.OptionalTag>(선택)</S.OptionalTag>
          </S.FormLabel>
          <ChoiceChips
            ariaLabel="역사적 단위 분류"
            value={selectedEntityKind ?? ''}
            onChange={(next) =>
              setValue('entityKind', next === '' ? null : next, {
                shouldValidate: true,
                shouldDirty: true,
              })
            }
            options={[
              { value: '' as const, label: '자동' },
              ...ENTITY_KIND_OPTIONS.map((option) => ({
                value: option.value,
                label: option.label,
                title: `예: ${option.example}`,
              })),
            ]}
          />
          <S.FormHelp>
            {ENTITY_KIND_OPTIONS.map(
              (option) => `${option.label}: ${option.example}`,
            ).join(' · ')}
          </S.FormHelp>
        </S.FormField>

        {/* 존속 기간 — 사건 등록 폼 '기간'처럼 시작 | 종료 두 칸 */}
        <S.FormField>
          <S.FormLabel>
            존속 기간<S.OptionalTag>(선택)</S.OptionalTag>
          </S.FormLabel>
          <KitDateRangeRow>
            <KitDateRangeColumn>
              <KitDateRangeLabel>시작</KitDateRangeLabel>
              <PeriodDateField
                ariaLabel="존속 시작"
                pickerTitle="존속 시작 선택"
                era={watch('startEra')}
                year={watch('startYear')}
                month={watch('startMonth')}
                day={watch('startDay')}
                onChange={({ era, year, month, day }) => {
                  const opts = { shouldValidate: true, shouldDirty: true }
                  setValue('startEra', era, opts)
                  setValue('startYear', year, opts)
                  setValue('startMonth', month, opts)
                  setValue('startDay', day, opts)
                }}
              />
            </KitDateRangeColumn>
            <KitDateRangeColumn>
              <KitDateRangeLabel>종료</KitDateRangeLabel>
              <PeriodDateField
                ariaLabel="존속 종료"
                pickerTitle="존속 종료 선택"
                error={!!errors.endYear}
                era={watch('endEra')}
                year={watch('endYear')}
                month={watch('endMonth')}
                day={watch('endDay')}
                onChange={({ era, year, month, day }) => {
                  const opts = { shouldValidate: true, shouldDirty: true }
                  setValue('endEra', era, opts)
                  setValue('endYear', year, opts)
                  setValue('endMonth', month, opts)
                  setValue('endDay', day, opts)
                }}
              />
            </KitDateRangeColumn>
          </KitDateRangeRow>
          {(() => {
            const sEra = watch('startEra')
            const sYear = watch('startYear')
            const eEra = watch('endEra')
            const eYear = watch('endYear')
            if (!sEra || sYear == null || !eEra || eYear == null) return null
            const startAbs = sEra === 'BC' ? -sYear : sYear
            const endAbs = eEra === 'BC' ? -eYear : eYear
            const duration = endAbs - startAbs
            if (duration < 0) {
              return (
                <DurationHint $invalid>
                  종료가 시작보다 이릅니다. 시점을 확인해주세요.
                </DurationHint>
              )
            }
            return (
              <DurationHint>
                약 <strong>{duration.toLocaleString()}년</strong> 지속
              </DurationHint>
            )
          })()}
          <S.FormHelp>
            연도만 알면 연도만 적으세요. 달력 아이콘으로 고를 수도 있고, 오른쪽
            &lsquo;서기&rsquo;를 누르면 기원전으로 바뀝니다 (존속 중이면 종료 비워두기)
          </S.FormHelp>
        </S.FormField>
      </S.FormSection>

      {/* ─── 관계 ─── */}
      <S.FormSection data-form-section="relations">
        <S.FormSectionHeader>
          <div>
            <S.FormSectionTitle>관계</S.FormSectionTitle>
          </div>
        </S.FormSectionHeader>

        <S.FormField>
          <S.FormLabel htmlFor="parentModernCountryIds">
            오늘날 속한 국가<S.OptionalTag>(선택)</S.OptionalTag>
          </S.FormLabel>
          <KitSelectedItems>
            {modernCountries
              .filter((country) => selectedModernCountries.includes(country.id))
              .map((country) => (
                <KitSelectedItem key={country.id}>
                  <span>{country.name}</span>
                  <KitRemoveButton
                    type="button"
                    aria-label={`'${country.name}' 연결 해제`}
                    onClick={() =>
                      setSelectedModernCountries((prev) =>
                        prev.filter((id) => id !== country.id),
                      )
                    }
                  >
                    <FiX size={14} />
                  </KitRemoveButton>
                </KitSelectedItem>
              ))}
            <KitAddButton
              type="button"
              onClick={() => setShowModernCountryModal(true)}
            >
              <FiPlus size={16} />
              {selectedModernCountries.length === 0 ? '국가 선택' : '추가'}
            </KitAddButton>
          </KitSelectedItems>
          {selectedModernCountries.length === 0 && (
            <AlertBox variant="warning">
              미연결 시 이 역사국가에 등록된 인물의 임기·내각이 현대 국가
              행정조직 뷰(국가 → 행정부)에서 보이지 않을 수 있습니다.
            </AlertBox>
          )}
        </S.FormField>

        {historicalCountries.length > 0 && (
          <>
            {isCreateMode && (
              <S.FormField>
                <S.FormLabel>
                  상위국(소속)<S.OptionalTag>(선택)</S.OptionalTag>
                </S.FormLabel>
                <KitSelectedItems>
                  {suzerainId && (
                    <KitSelectedItem>
                      <span>
                        {historicalCountries.find((country) => country.id === suzerainId)?.name ??
                          '선택한 국가'}
                      </span>
                      <KitRemoveButton
                        type="button"
                        aria-label="상위국 연결 해제"
                        onClick={() => setSuzerainId(null)}
                      >
                        <FiX size={14} />
                      </KitRemoveButton>
                    </KitSelectedItem>
                  )}
                  <KitAddButton type="button" onClick={() => setShowSuzerainModal(true)}>
                    <FiPlus size={16} />
                    {suzerainId ? '변경' : '국가 선택'}
                  </KitAddButton>
                </KitSelectedItems>
                {suzerainId && (
                  <ChoiceChips
                    ariaLabel="상위국과의 관계"
                    value={suzerainRole}
                    onChange={(next) => {
                      if (next) setSuzerainRole(next)
                    }}
                    options={SUZERAIN_ROLE_OPTIONS}
                  />
                )}
                <S.FormHelp>
                  존속하는 동안 이 나라가 안에 들어 있던 나라입니다. 예: 튀링겐 공국 → 프랑크 왕국(속국).
                  뒤를 이은 나라가 아니므로 아래 &lsquo;다음으로 이어진 국가&rsquo;와 다릅니다.
                </S.FormHelp>
                {suzerainId && selectedParentHistoricalIds.includes(suzerainId) && (
                  <AlertBox variant="warning">
                    상위국을 &lsquo;다음으로 이어진 국가&rsquo;에도 넣었습니다. 보호국·속국이 그 상위국에
                    병합됐다면 전환 유형을 정복·합병·조약으로 고르세요. 공작령·속국이 직할로 편입되며
                    끝났다면 계승이 아니니 아래에서 빼 주세요 — 그대로는 저장되지 않습니다.
                  </AlertBox>
                )}
              </S.FormField>
            )}
            <S.FormField>
              <S.FormLabel htmlFor="parentHistoricalCountryIds">
                다음으로 이어진 국가<S.OptionalTag>(선택)</S.OptionalTag>
              </S.FormLabel>
              <KitSelectedItems>
                {selectedSuccessorCountries.map((country) => (
                    <KitSelectedItem key={country.id}>
                      <span>{country.name}</span>
                      <KitRemoveButton
                        type="button"
                        aria-label={`'${country.name}' 연결 해제`}
                        onClick={() =>
                          setSelectedParentHistoricalIds((prev) =>
                            prev.filter((id) => id !== country.id),
                          )
                        }
                      >
                        <FiX size={14} />
                      </KitRemoveButton>
                    </KitSelectedItem>
                  ))}
              </KitSelectedItems>
              <SearchableSelect
                id="parentHistoricalCountryIds"
                options={successorOptions}
                value=""
                onChange={(nextId) => {
                  if (!nextId) return
                  setSelectedParentHistoricalIds((prev) =>
                    prev.includes(nextId) ? prev : [...prev, nextId],
                  )
                }}
                placeholder={
                  selectedParentHistoricalIds.length === 0
                    ? '역사적 국가 선택'
                    : '국가 추가'
                }
                searchPlaceholder="국가명·기간 검색…"
                ariaLabel="다음으로 이어진 국가 추가"
                clearable={false}
                emptyMessage="더 고를 역사적 국가가 없습니다"
                maxWidth={360}
              />
              <S.FormHelp>예: 고려 → 조선, 무로마치 → 에도</S.FormHelp>
            </S.FormField>
            {selectedParentHistoricalIds.length > 0 && (
              <S.FormField>
                <S.FormLabel>어떻게 이어졌나</S.FormLabel>
                <ChoiceChips
                  ariaLabel="어떻게 이어졌나"
                  value={transitionEventType}
                  onChange={(next) => {
                    if (next === '') return
                    setTransitionEventType(next)
                    const group = TRANSITION_EVENT_GROUPS.find((candidate) =>
                      candidate.items.includes(next),
                    )
                    if (group) setTransitionScope(group.defaultScope)
                  }}
                  groups={TRANSITION_EVENT_GROUPS.map((group) => ({
                    label: group.label,
                    options: group.items.map((item) => ({
                      value: item,
                      label: TRANSITION_EVENT_LABELS[item],
                    })),
                  }))}
                />
                <S.FormHelp>
                  {(() => {
                    const group = TRANSITION_EVENT_GROUPS.find((candidate) =>
                      candidate.items.includes(transitionEventType),
                    )
                    if (group?.hint) return group.hint
                    return '변환 날짜는 다음 국가의 존속 시작 시점을 참조합니다.'
                  })()}
                </S.FormHelp>
                {editing?.id && (
                  <S.FormHelp>
                    이미 연결된 후임의 변천 유형·성격은 저장 시 유지됩니다. 개별
                    수정은 상세의 계승 탭에서 하세요. 여기서 고른 값은 새로 추가한
                    후임에만 적용됩니다.
                  </S.FormHelp>
                )}
              </S.FormField>
            )}
            {selectedParentHistoricalIds.length > 0 && (
              <S.FormField>
                <S.FormLabel>변환 성격</S.FormLabel>
                <ChoiceChips
                  ariaLabel="변환 성격"
                  value={transitionScope}
                  onChange={(next) => setTransitionScope(next)}
                  options={[
                    { value: '' as const, label: '자동', title: '변환 유형으로 추정' },
                    {
                      value: 'STATE_SUCCESSION' as const,
                      label: '국가 계승',
                      title: '주권 단위 변경',
                    },
                    {
                      value: 'REGIME_CHANGE' as const,
                      label: '정권 교체',
                      title: '영토는 그대로',
                    },
                  ]}
                />

                <RelationPreview>
                  <RelationNode>{watch('name') || '이 국가'}</RelationNode>
                  <RelationArrow>
                    <svg
                      width="20"
                      height="10"
                      viewBox="0 0 20 10"
                      fill="none"
                    >
                      <path
                        d="M0 5 L16 5 M12 1 L16 5 L12 9"
                        stroke="currentColor"
                        strokeWidth="1.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <span className="label">
                      {TRANSITION_EVENT_LABELS[transitionEventType]}
                    </span>
                    <svg
                      width="20"
                      height="10"
                      viewBox="0 0 20 10"
                      fill="none"
                    >
                      <path
                        d="M0 5 L16 5 M12 1 L16 5 L12 9"
                        stroke="currentColor"
                        strokeWidth="1.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </RelationArrow>
                  <RelationNode $highlight>
                    {selectedSuccessorCountries
                      .map((country) => country.name)
                      .join(', ')}
                  </RelationNode>
                </RelationPreview>
              </S.FormField>
            )}
          </>
        )}
      </S.FormSection>

      {/* ─── 서술 ─── */}
      <S.FormSection data-form-section="narrative">
        <S.FormSectionHeader>
          <div>
            <S.FormSectionTitle>서술</S.FormSectionTitle>
          </div>
        </S.FormSectionHeader>

        <S.FormField>
          <S.FormLabel htmlFor="nameOrigin">
            이름의 유래<S.OptionalTag>(선택)</S.OptionalTag>
          </S.FormLabel>
          <TextareaWithCounterWrap
            length={(watch('nameOrigin') ?? '').length}
            max={500}
          >
            <FormTextarea
              id="nameOrigin"
              rows={3}
              placeholder="국가명의 어원이나 명칭의 유래를 입력해주세요"
              {...register('nameOrigin')}
              $error={!!errors.nameOrigin}
              style={{ minHeight: '80px' }}
            />
          </TextareaWithCounterWrap>
          {errors.nameOrigin && (
            <S.ErrorMessage>{errors.nameOrigin.message}</S.ErrorMessage>
          )}
        </S.FormField>

        <S.FormField>
          <S.FormLabel htmlFor="description">
            설명<S.OptionalTag>(선택)</S.OptionalTag>
          </S.FormLabel>
          {isLikelyRichTextHtml(watch('description') ?? '') && !forcePlainDescriptionEdit ? (
            <>
              <input type="hidden" {...register('description')} />
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: '8px',
                  border: '1px solid rgba(148, 163, 184, 0.28)',
                  maxHeight: '180px',
                  overflowY: 'auto',
                  fontSize: '13.5px',
                }}
              >
                <RichTextReadView html={watch('description') ?? ''} />
              </div>
              <S.FormHelp>
                상세 대시보드 에디터에서 작성된 서식 문서입니다(폼 저장 시 서식이 그대로 유지됩니다).{' '}
                <button
                  type="button"
                  onClick={() => setForcePlainDescriptionEdit(true)}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    padding: 0,
                    color: 'inherit',
                    textDecoration: 'underline',
                    cursor: 'pointer',
                    fontSize: 'inherit',
                  }}
                >
                  원문 직접 편집
                </button>
              </S.FormHelp>
            </>
          ) : (
            <TextareaWithCounterWrap
              length={(watch('description') ?? '').length}
              max={1000}
            >
              <FormTextarea
                id="description"
                rows={4}
                placeholder="역사적 국가에 대한 설명을 입력해주세요"
                {...register('description')}
                $error={!!errors.description}
                style={{ minHeight: '100px' }}
              />
            </TextareaWithCounterWrap>
          )}
          {errors.description && (
            <S.ErrorMessage>{errors.description.message}</S.ErrorMessage>
          )}
        </S.FormField>

        <S.FormField>
          <S.FormLabel htmlFor="history">
            역사<S.OptionalTag>(선택)</S.OptionalTag>
          </S.FormLabel>
          <TextareaWithCounterWrap
            length={(watch('history') ?? '').length}
            max={10000}
          >
            <FormTextarea
              id="history"
              rows={8}
              placeholder="역사적 국가의 역사를 자유롭게 서술해주세요 (마크다운 지원)"
              {...register('history')}
              $error={!!errors.history}
              style={{ minHeight: '180px' }}
            />
          </TextareaWithCounterWrap>
          {errors.history && (
            <S.ErrorMessage>{errors.history.message}</S.ErrorMessage>
          )}
        </S.FormField>
      </S.FormSection>
    </>
  )

  return (
    <>
      <S.Form
        id="historical-country-form"
        onSubmit={handleSubmit(onSubmit)}
        autoComplete="off"
        noValidate
      >
        <S.SideLabelFormLayout>{formBody}</S.SideLabelFormLayout>
      </S.Form>

      {/* 연결된 현대 국가 선택: 공용 모달 (현대 국가만 표시, 다중 선택) */}
      <CountryPicker
        mode="batch"
        isOpen={showModernCountryModal}
        onClose={() => setShowModernCountryModal(false)}
        title="연결된 현대 국가 선택 (여러 개 선택 가능)"
        modernCountries={modernCountries.map((countryOption) => ({
          id: countryOption.id,
          name: countryOption.name,
        }))}
        historicalCountries={[]}
        scope="modern"
        selectedIds={selectedModernCountries}
        onCommit={(countries) =>
          setSelectedModernCountries(
            countries.map((pickedCountry) => pickedCountry.id),
          )
        }
        placeholder="국가명으로 검색..."
      />

      {/* 상위국 선택: 공용 모달 (역사적 국가만 표시, 하나만) */}
      <CountryPicker
        mode="single"
        isOpen={showSuzerainModal}
        onClose={() => setShowSuzerainModal(false)}
        title="상위국 선택 (이 나라가 안에 들어 있던 나라)"
        modernCountries={[]}
        historicalCountries={historicalCountries.map((country) => ({
          id: country.id,
          name: country.name,
        }))}
        scope="historical"
        onSelect={(country) => {
          setSuzerainId(country.id)
          setShowSuzerainModal(false)
        }}
        placeholder="국가명으로 검색..."
      />

    </>
  )
}
