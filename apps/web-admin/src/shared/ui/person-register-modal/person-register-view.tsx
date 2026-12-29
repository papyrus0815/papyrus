/**
 * 인물 등록·수정 뷰.
 * - 역대 수반 폼과 같은 공용 레이아웃을 쓰되 인물 폼 전용 인터랙션을 가진다:
 *   인라인 세그먼트(성별·사망유형), 박스로 묶인 출생/사망, 고급 정보 접기,
 *   탭 카운트 배지·완료 인디케이터, 이름 미리보기·향년, 가족 카드,
 *   썸네일 drag&drop·paste, sticky 저장 푸터, localStorage draft.
 */
import React, {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react'

import { useQueryClient } from '@tanstack/react-query'

import {
  FiAlertCircle,
  FiAlertTriangle,
  FiRotateCcw,
  FiX,
} from 'react-icons/fi'
import {
  LuHourglass,
  LuIdCard,
  LuLandmark,
  LuLanguages,
  LuScrollText,
  LuUsers,
} from 'react-icons/lu'

import { onContentRegistered } from '@/entities/gamification'
import {
  type PersonFormAssistFamilyMember,
  type PersonFormAssistPlace,
  type PersonFormAssistRelationship,
  type PersonFormAssistResponse,
  type PersonFormAssistTenure,
  assistDynastyForm,
  assistPersonForm,
} from '@/shared/api/ai-copilot'
import { getAllCountries } from '@/shared/api/countries'
import type { CountryResponseDto } from '@/shared/api/countries'
import { dynastyApi } from '@/shared/api/dynasty'
import { getAllHistoricalCountries } from '@/shared/api/historical-countries'
import type { HistoricalCountryResponseDto } from '@/shared/api/historical-countries'
import {
  type CreatePersonDto as CreatePersonInput,
  type Era,
  type SpouseRelationInput,
  type UpdatePersonDto as UpdatePersonInput,
  createPerson,
  updatePerson,
} from '@/shared/api/persons'
import { type PersonResponseDto, getAllPersons } from '@/shared/api/persons'
import { getPersonDetailById } from '@/shared/api/persons-detail'
import { getAllReligions } from '@/shared/api/religions'
import {
  getUploadImageUrl,
  uploadImage,
  validateImageFile,
} from '@/shared/api/upload'
import { isoToDateInput, signedDateFromParts } from '@/shared/lib/iso-date'
import { findSimilarDynasty } from '@/shared/lib/korean-name-similarity'
import { marriageRankOrder } from '@/shared/lib/marriage-rank-labels'
import { normalizeNicknameType } from '@/shared/lib/nickname-type-labels'
import {
  emptyPartialDateParts,
  hasAnyPartialDateInput,
  isPartialRangeInverted,
  parsePartialDateString,
  partialDateFromResponse,
  partialDateFromStructured,
  partialPartsSortKey,
  partialPartsToDateInfo,
} from '@/shared/lib/partial-date-string'
import { getPersonDisplayName } from '@/shared/lib/person-display-name'
import {
  AiFormAssistPanel,
  AiInlineQuickFillButton,
} from '@/shared/ui/ai-form-assist-bar'
import { confirm } from '@/shared/ui/confirm-dialog'
import { ConfirmDialog } from '@/shared/ui/confirm-dialog/confirm-dialog'
import { DatePickerModal } from '@/shared/ui/date-picker/date-picker-modal'
import { FormInput } from '@/shared/ui/form-input/form-input'
import { type PlaceResult } from '@/shared/ui/place-autocomplete/place-autocomplete'
import { KitFormLoading } from '@/shared/ui/register-form-kit/register-form-kit'
import {
  FieldControl,
  FieldLabel,
  FieldRow,
  FormRows,
  FormSectionInner,
  NameOrderControl,
  NameOrderLabel,
  Required,
  SubmitButton,
} from '@/shared/ui/register-form-layout/register-form-layout.styles'
import { SegmentControl } from '@/shared/ui/segment-control/segment-control'
import { notify } from '@/shared/ui/toast'

import { AiDraftSummaryLine } from './ai-draft-summary-line'
import {
  AiFoundDynasty,
  type AiFoundParentItem,
  AiFoundParents,
} from './ai-found-family'
import {
  COUNTRY_OPTION_LIMIT,
  buildCountrySearchOptions,
  encodeCountryValue,
  signedYearOf,
} from './country-search-options'
import {
  GENDER_OPTIONS,
  type PersonDraftSnapshot,
  REQUIRED_MESSAGES,
  buildInitialDate,
  calcLifespan,
  formatRelativeTime,
  normalizePersonNamePayloadFields,
  parseDateString,
  resolveNameRequiredError,
} from './person-register-view.helpers'
import {
  BiographyArea,
  BiographyLockedNote,
  ConflictReloadBtn,
  DraftBanner,
  DraftBannerActions,
  DraftBannerIcon,
  DraftBannerText,
  DraftDiscardBtn,
  DraftRestoreBtn,
  FieldError,
  FieldErrorActionBtn,
  FormGroup,
  FormGroupIcon,
  FormGroupSummaryBadge,
  FormGroupTitle,
  InlineFields,
  LoadingHost,
  NameAndBiographyGroups,
  NameCell,
  NamePreviewBadge,
  NotFoundDesc,
  NotFoundIcon,
  NotFoundPanel,
  NotFoundTitle,
  OriginalNameInputWrap,
  PersonFormLayoutWrap,
  ProfileAvatarColumn,
  ProfileHeader,
  ProfileIdentity,
  ProfileIdentityBlock,
  SplitColumnLeft,
  SplitColumnRight,
  SplitColumnsGrid,
  TopAlert,
} from './person-register-view.styles'
import {
  type DynastyOptionSource,
  buildDynastySearchOptions,
  estimateBirthAnchor,
} from './relation-search-options'
import { AffiliationSection } from './sections/affiliation-section'
import {
  type CountryAffiliationRow,
  CountryAffiliationsSection,
  hasAffiliationDateError,
  makeAffiliationRow,
} from './sections/country-affiliations-section'
import {
  FamilySection,
  type SpouseFormRow,
  normalizeSpouseRow,
} from './sections/family-section'
import { InlineSearchSelect } from './sections/inline-search-select'
import { LifeSection } from './sections/life-section'
import { type NicknameRow, NicknameSection } from './sections/nickname-section'
import { PlaceFields } from './sections/place-fields'
import { ProfilePhotoField } from './sections/profile-photo-field'
import { usePersonDraft } from './use-person-draft.hook'

// 옵션·헬퍼·Draft 타입은 person-register-view.helpers.ts에서 import.

// ─── Component ────────────────────────────────────────────────────────────────

export interface PersonRegisterViewHandle {
  submit: (options?: { continueAfterSave?: boolean }) => void
  reset: () => void
  toggleAiAssist?: () => void
  /**
   * 방금 등록한 인물의 주 국적을 남긴 채 빈 폼으로 — 등록 완료 다이얼로그의 '다른 인물 등록'과 같다.
   * 단계형 모달이 마지막 단계(재위·재임)에서 다음 인물로 넘어갈 때 쓴다.
   */
  registerAnother?: () => void
  /**
   * 마지막으로 적용한 AI 초안의 재위·재임·인간관계 후보 — 수정 모달이 5·7단계로 넘어갈 때 읽는다
   * (신규 등록은 저장 직후 onCreatedAdvance 요약으로 받는다).
   */
  getAiSuggestions?: () => {
    tenures: PersonFormAssistTenure[]
    relationships: PersonFormAssistRelationship[]
  }
  /**
   * 빠른 등록 모달 → 등록 페이지로 옮기기 직전 — 쓰던 칸을 임시저장에 바로 적고, 임시저장에 못 담는 것
   * (고른 사진 파일·AI 후보)을 돌려준다. 옮길 내용이 없으면 null.
   */
  prepareHandoff?: () => PersonRegisterHandoff | null
}

/** 폼을 다른 지면(등록 페이지)에서 이어 쓸 때 넘기는 것 — 칸 값은 임시저장(localStorage)이 옮긴다 */
export interface PersonRegisterHandoff {
  /** 아직 올리지 않은 프로필 사진 */
  photo: File | null
  tenures: PersonFormAssistTenure[]
  relationships: PersonFormAssistRelationship[]
}

/**
 * 단계형 등록 — 모달이 폼을 한 주제씩 나눠 보여 줄 때.
 * 1 기본(사진·이름·국적·성별 + 원어·뜻·별칭 + 약력) · 2 생몰 · 3 소속 · 4 가족 → 여기까지가 인물 폼(4에서 등록),
 * 5 재위·재임 · 6 경력·학력 · 7 인간관계 = 저장 뒤 단계(폼은 숨김).
 * 모든 묶음은 마운트된 채 숨겨 두므로 단계를 오가도 입력·하위 상태가 남는다.
 */
export type PersonRegisterWizardStep = 1 | 2 | 3 | 4 | 5 | 6 | 7

/** 인물 폼의 마지막 단계(여기서 저장) — 이후 단계는 저장된 인물에 붙는 기록 */
export const PERSON_FORM_LAST_STEP = 4

/** 검증 오류 칸 → 그 칸이 있는 단계. 폼 단위 오류(`_form`)는 없음(지금 단계 유지) */
export const PERSON_ERROR_STEP: Readonly<
  Record<string, PersonRegisterWizardStep>
> = {
  name: 1,
  countryId: 1,
  gender: 1,
  birth: 2,
  death: 2,
}

/** 단계형 등록에서 저장 직후 모달에 넘기는 요약 — 재위·재임 단계의 머리와 국가 미리 채우기용 */
export interface PersonRegisterCreatedSummary {
  id: string
  displayName: string
  /** 주 국적(현대) — 비어 있으면 '' */
  countryId: string
  /** 주 국적(역사) — 비어 있으면 '' */
  historicalCountryId: string
  /** 마지막으로 적용한 AI 초안의 재위·재임 후보 — 5단계가 'AI 제안'으로 보여 준다 */
  aiTenures?: PersonFormAssistTenure[]
  /** 마지막으로 적용한 AI 초안의 인간관계 후보 — 7단계가 'AI 제안'으로 보여 준다 */
  aiRelationships?: PersonFormAssistRelationship[]
}

export interface PersonRegisterFormState {
  isEditMode: boolean
  isLoading: boolean
  isSubmitting: boolean
  isValid: boolean
  firstError?: string
  firstErrorTarget?: 'name' | 'countryId' | 'gender'
  missingCount?: number
  draftSavedAt?: number | null
  lifeFilled?: boolean
  affiliationSectionCount?: number
  familySectionCount?: number
  isAiAssistOpen?: boolean
  isAiAssistLoading?: boolean
  /** 지금 폼에 적힌 이름(표시 순서 적용) — 저장 뒤 단계·지면 머리에서 '누구'인지 보여 줄 때 */
  displayName?: string
}

export interface PersonRegisterViewProps {
  initialCountryId?: string | null
  /** 주 국적을 역사국가로 미리 채울 때 — initialCountryId(현대)가 있으면 그쪽이 우선 */
  initialHistoricalCountryId?: string | null
  onCancel: () => void
  onSuccess?: (personId: string) => void
  /**
   * create 성공 직후 호출 — 캐시 무효화 등 부수효과 전용.
   * 여기서 모달을 닫거나 페이지를 이동하면 "다른 인물 이어서 등록" 다이얼로그가
   * 그려지기 전에 폼이 언마운트되므로 절대 닫기/이동을 하면 안 된다.
   * 닫기/이동은 다이얼로그 응답 후 onViewDetail(상세 보기)·onSuccess(닫기)·onCancel로 실행된다.
   */
  onCreated?: (personId: string) => void
  /**
   * 있으면 등록 완료 다이얼로그에 "상세 보기"(주 액션)를 노출하고, 선택 시 호출한다.
   * 호출부가 폼을 닫고 등록된 인물 상세로 이동하는 책임을 진다(모달=닫기+navigate, 페이지=navigate).
   * 없으면 다이얼로그는 기존 2지 분기("다른 인물 등록"/"닫기")로 유지된다.
   */
  onViewDetail?: (personId: string) => void
  /** 있으면 수정 모드: 해당 인물 로드 후 폼에 채우고 저장 시 update 호출 */
  editPersonId?: string | null
  /** 제출 중 상태 변경 시 부모에게 알림 (외부 하단 버튼 disabled용) */
  onSubmittingChange?: (v: boolean) => void
  /** 폼에 미저장 변경이 있는지 부모에게 알림 (닫기 시 경고용) */
  onDirtyChange?: (dirty: boolean) => void
  /** 필수 필드 채움 변화 — 모달 헤더 인디케이터/사이드 인덱스용 */
  onValuesChange?: (values: {
    name: boolean
    gender: boolean
    countryId: boolean
  }) => void
  /** 제출 버튼 라벨이 변할 때 부모에게 알림 (페이지 모드 sticky 푸터 버튼용) */
  onSubmitLabelChange?: (label: string) => void
  /**
   * 현재 렌더 중인 폼 섹션 목록 — 모달 셸의 좌측 scroll-spy 인덱스용.
   * "더 입력"이 접히면 상세 섹션은 빠지고, 펼치면 추가된다(없는 앵커 클릭 방지).
   */
  onSectionsChange?: (
    sections: { id: string; label: string; filled?: boolean }[],
  ) => void
  /** 사건 등록 모달과 동일한 2단 좌우 분할 / 1단 세로 레이아웃 모드 */
  layoutMode?: 'split' | 'single'
  /** 모달 래퍼(헤더 초기화·푸터 제출/등록 후 계속) 제어용 핸들 */
  formHandleRef?: React.MutableRefObject<PersonRegisterViewHandle | null>
  /** 모달 래퍼(헤더 섹션 배지·푸터 필수 안내/준비 완료 상태) 동기화 콜백 */
  onFormStateChange?: (state: PersonRegisterFormState) => void
  /** 단계형 등록의 현재 단계 — 없으면 모든 묶음을 한 화면에 */
  wizardStep?: PersonRegisterWizardStep
  /** 빠른 등록 — 1단계에서 필수 칸 묶음만 보이고 이름 상세·약력은 숨긴다(값은 남는다) */
  basicOnly?: boolean
  /** 단계형 1~3단계에서 ⌘↵ — 저장 대신 다음 단계로 */
  onWizardNext?: () => void
  /**
   * 검증 실패 직후(첫 오류 칸으로 포커스하기 전) — 단계형 모달이 그 칸이 있는 단계로 먼저 넘긴다.
   * `_form`은 칸이 없는 폼 단위 오류(배우자 등)라 단계를 옮기지 않는다.
   */
  onInvalidSubmit?: (firstErrorKey: string | undefined) => void
  /**
   * 있으면 신규 등록 성공 뒤 완료 다이얼로그 대신 이 콜백으로 넘긴다(단계형 모달의 재위·재임 단계).
   * '등록 후 계속'(⇧⌘↵)은 지금처럼 바로 다음 인물로 이어 간다.
   */
  onCreatedAdvance?: (summary: PersonRegisterCreatedSummary) => void
  /**
   * 이미 받아 둔 AI 인물 초안 — 열리자마자 'AI 초안' 버튼과 같은 규칙으로 폼에 채운다(AI를 다시 부르지 않음).
   * 사건 AI의 '미등록 연관 후보 → 자세히 등록'이 미리보기 카드에서 본 초안을 그대로 넘긴다.
   */
  initialAiDraft?: { prompt: string; response: PersonFormAssistResponse } | null
  /** 단계형 모달에서 다른 단계로 넘겨 달라고 할 때 — AI 초안 요약 줄의 '미등록 가문·부모'가 3·4단계로 간다 */
  onRequestWizardStep?: (step: PersonRegisterWizardStep) => void
  /**
   * 임시저장을 묻지 않고 바로 이어 쓴다(신규 전용) — 빠른 등록에서 '자세히 쓰기'로 넘어왔거나 등록 페이지를
   * 새로고침했을 때. 객체를 주면 임시저장에 없는 사진·AI 후보까지 채운다.
   */
  resumeDraft?: boolean | PersonRegisterHandoff
}

/**
 * 폼 필드 단일 레지스트리용 디스크립터.
 * snapshot(저장)·reset(초기화)·restore(임시저장 복원)가 모두 이 목록에서 파생되어,
 * 필드를 추가/삭제할 때 세 곳을 따로 고치다 빠뜨리는 drift를 구조적으로 차단한다.
 */
type FormFieldDesc = {
  key: keyof PersonDraftSnapshot
  /** 현재 값 읽기 (snapshot 직렬화용) */
  get: () => unknown
  /** 기본값으로 초기화 (reset) */
  reset: () => void
  /** 직렬화된 raw 값으로 복원 — 누락 시 기본값 (restore) */
  restore: (raw: unknown) => void
}

/** 서식(HTML)이 든 약력 — 예전 편집기로 쓴 것. 이 폼의 일반 텍스트 칸에서는 고치지 않는다 */
function biographyHasMarkup(text: string): boolean {
  return /<[a-z][^>]*>/i.test(text)
}

/** 타입세이프 필드 디스크립터 팩토리 — 키별 값 타입을 setter와 묶어 캡처. */
function makeFormField<K extends keyof PersonDraftSnapshot>(
  key: K,
  get: () => Exclude<PersonDraftSnapshot[K], undefined>,
  set: (v: Exclude<PersonDraftSnapshot[K], undefined>) => void,
  def: Exclude<PersonDraftSnapshot[K], undefined>,
): FormFieldDesc {
  return {
    key,
    get,
    reset: () => set(def),
    restore: (raw) =>
      set(
        (raw as Exclude<PersonDraftSnapshot[K], undefined> | undefined) ?? def,
      ),
  }
}

export function PersonRegisterView({
  initialCountryId,
  initialHistoricalCountryId,
  onCancel,
  onSuccess,
  onCreated,
  onViewDetail,
  editPersonId,
  onSubmittingChange,
  onDirtyChange,
  onValuesChange,
  onSubmitLabelChange,
  onSectionsChange,
  layoutMode = 'single',
  formHandleRef,
  onFormStateChange,
  wizardStep,
  basicOnly = false,
  onWizardNext,
  onInvalidSubmit,
  onCreatedAdvance,
  initialAiDraft,
  onRequestWizardStep,
  resumeDraft = false,
}: PersonRegisterViewProps) {
  const isEditMode = Boolean(editPersonId)
  // 기본 정보
  const [name, setName] = useState('')
  const [surname, setSurname] = useState('')
  const [middleName, setMiddleName] = useState('')
  // 'auto' = 소속 국가 기본 순서 따름(저장 시 null). korean/western은 개인 오버라이드.
  const [nameFormat, setNameFormat] = useState<'auto' | 'korean' | 'western'>(
    'auto',
  )
  const [originalName, setOriginalName] = useState('')
  const [surnameMeaning, setSurnameMeaning] = useState('')
  const [nameMeaning, setNameMeaning] = useState('')
  const [middleNameMeaning, setMiddleNameMeaning] = useState('')
  const [gender, setGender] = useState('')
  // 생몰
  const [isBirthDateUnknown, setIsBirthDateUnknown] = useState(false)
  const [isBirthDateApproximate, setIsBirthDateApproximate] = useState(false)
  const [isDeathDateApproximate, setIsDeathDateApproximate] = useState(false)
  const [birthEra, setBirthEra] = useState<Era>('AD')
  const [birthYear, setBirthYear] = useState('')
  const [birthMonth, setBirthMonth] = useState('')
  const [birthDay, setBirthDay] = useState('')
  const [isDeathDateUnknown, setIsDeathDateUnknown] = useState(false)
  const [isAlive, setIsAlive] = useState(false)
  const [deathEra, setDeathEra] = useState<Era>('AD')
  const [deathType, setDeathType] = useState<string>('')
  const [deathCause, setDeathCause] = useState<string>('')
  const [deathNote, setDeathNote] = useState<string>('')
  const [birthNote, setBirthNote] = useState<string>('')
  /** 약력(인물 요약) — AI 초안이 채우고 저장 시 함께 보낸다 */
  const [biography, setBiography] = useState<string>('')
  /** 수정 모드에서 불러온 약력 원본 — 바뀌었을 때만 보내고, 서식(HTML) 약력은 여기서 고치지 않는다 */
  const loadedBiographyRef = useRef<string>('')
  const [deathYear, setDeathYear] = useState('')
  const [deathMonth, setDeathMonth] = useState('')
  const [deathDay, setDeathDay] = useState('')
  // 활동시기(floruit) — 생몰이 둘 다 미상일 때만 노출. 크기값 연도 문자열 + era.
  const [floruitStartYear, setFloruitStartYear] = useState('')
  const [floruitEndYear, setFloruitEndYear] = useState('')
  const [floruitEra, setFloruitEra] = useState<Era>('AD')
  // 소속
  const [countryId, setCountryId] = useState<string>(initialCountryId ?? '')
  // 주 국적이 역사(과거) 국가일 때의 FK — 현대 countryId와 상호배타.
  // 선택/편집로드/reset 등 모든 write 사이트에서 반드시 반대 필드를 비운다(둘 다 set 금지).
  const [historicalCountryId, setHistoricalCountryId] = useState<string>('')
  const [countryName, setCountryName] = useState<string>('')
  /** 주 국적 id — 현대(countryId) 우선, 없으면 역사(historicalCountryId). 읽기 전용 파생. */
  const primaryCountryId = countryId || historicalCountryId
  // 추가 국가 소속(다중) — 주 국적 외 출생지·복무·망명 등
  const [countryAffiliations, setCountryAffiliations] = useState<
    CountryAffiliationRow[]
  >([])
  const [birthCityId, setBirthCityId] = useState('')
  const [deathCityId, setDeathCityId] = useState('')
  const [birthPlace, setBirthPlace] = useState<PlaceResult | null>(null)
  const [deathPlace, setDeathPlace] = useState<PlaceResult | null>(null)
  const [burialPlace, setBurialPlace] = useState<PlaceResult | null>(null)
  const [birthHistoricalLabel, setBirthHistoricalLabel] = useState('')
  const [deathHistoricalLabel, setDeathHistoricalLabel] = useState('')
  const [burialHistoricalLabel, setBurialHistoricalLabel] = useState('')
  const [burialNote, setBurialNote] = useState('')
  /** 편집 로드 시 존재하던 일설(ALTERNATIVE)·거처(RESIDENCE) 등 비기본 PersonPlace 행 보존용 */
  const [preservedExtraPlaces, setPreservedExtraPlaces] = useState<any[]>([])
  const [dynastyId, setDynastyId] = useState('')
  const [religionId, setReligionId] = useState('')
  // 가족
  const [fatherId, setFatherId] = useState('')
  const [motherId, setMotherId] = useState('')
  const [adoptiveFatherId, setAdoptiveFatherId] = useState('')
  const [adoptiveMotherId, setAdoptiveMotherId] = useState('')
  // 사생아·서출 — 가계도 카드 별표(*) 마커
  const [illegitimate, setIllegitimate] = useState(false)
  // 출생 서열 (1-base 숫자 문자열, 빈 문자열 = 미지정)
  const [birthOrder, setBirthOrder] = useState('')
  // 성별 내 출생 서열 (장남=1, 2남=2, 장녀=1 등)
  const [genderBirthOrder, setGenderBirthOrder] = useState('')
  /**
   * 배우자 관계 목록(반복 행) — 각 행: 배우자 + 혼인 시작/종료일 + 메모.
   * 다중 배우자(정실/후궁·순차 재혼)와 결혼일을 폼에서 직접 편집·추가/삭제한다.
   * (과거: 스칼라 첫 슬롯 + 숨은 보존 배열로 둘째 이후는 편집 불가·날짜 입력 불가였음)
   */
  const [spouseRows, setSpouseRows] = useState<SpouseFormRow[]>([])
  const [nicknameRows, setNicknameRows] = useState<NicknameRow[]>([])
  // 기타
  const [profileImageUrl, setProfileImageUrl] = useState('')

  const [showBirthDateModal, setShowBirthDateModal] = useState(false)
  const [showDeathDateModal, setShowDeathDateModal] = useState(false)
  const [showFatherModal, setShowFatherModal] = useState(false)
  const [showMotherModal, setShowMotherModal] = useState(false)
  const [showAdoptiveFatherModal, setShowAdoptiveFatherModal] = useState(false)
  const [showAdoptiveMotherModal, setShowAdoptiveMotherModal] = useState(false)
  const [showSpouseModal, setShowSpouseModal] = useState(false)
  /** 기본 섹션의 "원어 · 이름의 뜻 · 별칭" 접기 영역 */
  const [nameMeaningsOpen, setNameMeaningsOpen] = useState(false)
  /** 생애 섹션의 "출생/사망지 · 메모" 접기 영역 */
  const [lifeDetailsOpen, setLifeDetailsOpen] = useState(false)
  /** 소속 섹션의 "추가 국가 소속" 접기 영역 */
  const [extraAffiliationsOpen, setExtraAffiliationsOpen] = useState(false)
  /** 가족 섹션의 "부모 · 배우자" 접기 영역 */
  const [familyOpen, setFamilyOpen] = useState(false)
  /**
   * 등록 성공 직후 노출하는 다이얼로그 — "다른 인물 이어서 등록할까요?".
   * 사용자가 "다른 인물 등록"을 누르면 폼만 리셋하고 모달은 유지, "닫기"는 onCancel 호출.
   * 이전의 "또 등록" 체크박스를 대체 — 사용자가 사용 직전에 분기를 결정해 직관적.
   */
  const [showRegisterAgainDialog, setShowRegisterAgainDialog] = useState(false)
  /** 다이얼로그에 표시할 직전 등록 인물 — 표시 + recentlyRegistered 누적용. */
  const [lastCreatedPerson, setLastCreatedPerson] =
    useState<PersonResponseDto | null>(null)
  /**
   * 연속 등록(또 등록) 모드에서 직전 회차에 등록한 인물 — 최대 5명, 최신이 앞.
   * 가족 탭에서 부/모/배우자 슬롯 위에 후보 칩으로 노출. 가계 일괄 등록을 가속.
   */
  const [recentlyRegistered, setRecentlyRegistered] = useState<
    PersonResponseDto[]
  >([])
  /**
   * 수정 모드 인물 로드 상태.
   * - idle: 신규 모드 또는 편집 진입 전
   * - loading: detail API 호출 중
   * - loaded: 폼 채움 완료
   * - error: 로드 실패 → 폼 숨김 + NotFoundPanel
   */
  type EditLoadStatus = 'idle' | 'loading' | 'loaded' | 'error'
  const [editLoadStatus, setEditLoadStatus] = useState<EditLoadStatus>('idle')
  const isLoadingEdit = editLoadStatus === 'loading'
  const loadFailed = editLoadStatus === 'error'
  /** 신규 등록 모드에서 폼 강제 reset 트리거. registerAnother 흐름에서 사용. */
  const [resetCounter, setResetCounter] = useState(0)
  /** 썸네일 파일은 등록·저장 시에만 업로드. 미리보기용 blob URL */
  const [pendingThumbnailFile, setPendingThumbnailFile] = useState<File | null>(
    null,
  )
  const [thumbnailObjectUrl, setThumbnailObjectUrl] = useState<string | null>(
    null,
  )
  /** 수정 시 서버에 있던 썸네일을 저장 시 제거 */
  const [thumbnailMarkedForRemoval, setThumbnailMarkedForRemoval] =
    useState(false)
  /** 제출 중 이미지 업로드 단계(버튼 문구용) */
  const [uploadingThumbnail, setUploadingThumbnail] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [isDirty, setIsDirty] = useState(false)
  // AI 초안 도우미 상태
  const [aiPanelOpen, setAiPanelOpen] = useState(false)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiOverwrite, setAiOverwrite] = useState(false)
  const [aiLastSummary, setAiLastSummary] = useState<string | null>(null)
  const [aiErrorMessage, setAiErrorMessage] = useState<string | null>(null)
  const [aiDiagnostics, setAiDiagnostics] = useState<string[]>([])
  const [aiUnmatchedHints, setAiUnmatchedHints] = useState<{
    dynastyName: string | null
    fatherName: string | null
    motherName: string | null
  }>({ dynastyName: null, fatherName: null, motherName: null })
  const [quickCreatingKey, setQuickCreatingKey] = useState<string | null>(null)
  /** 마지막으로 적용한 AI 초안의 재위·재임 후보 — 저장 뒤 5단계로 넘긴다(폼 칸이 아니라 ref) */
  const aiTenureSuggestionsRef = useRef<PersonFormAssistTenure[]>([])
  /** 같은 초안의 인간관계 후보 — 저장 뒤 7단계로 넘긴다 */
  const aiRelationshipSuggestionsRef = useRef<PersonFormAssistRelationship[]>(
    [],
  )
  const [aiUndoSnapshot, setAiUndoSnapshot] =
    useState<PersonDraftSnapshot | null>(null)
  /**
   * 409(CC1) 충돌 후 '최신 내용 불러오기' 배너 노출 여부.
   * 충돌 시 토큰을 자동 갱신하지 않으므로, 사용자가 이 액션으로 재하이드레이션하기 전까지
   * 재저장은 계속 409로 막힌다(상대 세션 변경 무성 덮어쓰기 차단).
   */
  const [showConflictReload, setShowConflictReload] = useState(false)
  const dirtyTrackingEnabledRef = useRef(false)
  /** 수정 진입 시 로드한 상세의 updatedAt(CC1 낙관적 동시성 토큰). 저장 시 서버로 보내
      다른 세션이 먼저 저장했으면 409로 감지 → 덮어쓰기 대신 안내. */
  const loadedUpdatedAtRef = useRef<string | null>(null)
  /** 폼 최상단(TopAlert 포함) 스크롤 앵커 — _form-only 검증 실패 시 폴백 스크롤용. */
  const layoutRef = useRef<HTMLDivElement>(null)
  /** 409 '최신 내용 불러오기'로 재하이드레이션이 진행 중임을 표시 — 로드 완료 시 성공 토스트. */
  const reloadAfterConflictPendingRef = useRef(false)
  const uidPrefix = useId()
  const fid = useCallback((k: string) => `${uidPrefix}-${k}`, [uidPrefix])

  /** draft 복원 배너 — 진입 시 1회만 평가, 사용자 응답 후 사라짐. */
  const [pendingDraftSavedAt, setPendingDraftSavedAt] = useState<number | null>(
    null,
  )
  const draftScopeId = editPersonId ?? 'new'

  const queryClient = useQueryClient()
  const markDirty = useCallback(() => {
    if (dirtyTrackingEnabledRef.current) setIsDirty(true)
  }, [])

  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  // 모달 헤더 인디케이터/사이드 인덱스용 — 필수 필드 변화 알림.
  // 콜백을 ref에 보관해 deps에서 빼면 lint 비활성화 없이도 안정적.
  const onValuesChangeRef = useRef(onValuesChange)
  onValuesChangeRef.current = onValuesChange
  // create/reset 분기가 읽는 initialCountryId를 ref로 노출 — 편집 로드 effect deps에서 빼
  // initialCountryId 변동만으로 재fetch·재하이드레이션(수정 중 미저장 편집 소실)되는 것을 막는다.
  // create 모드의 실시간 initialCountryId 반영은 아래 별도 effect(setCountryId)가 담당한다.
  const initialCountryIdRef = useRef(initialCountryId)
  initialCountryIdRef.current = initialCountryId
  /** 현대국가가 우선(상호배타) — 역사국가는 현대가 비었을 때만 */
  const seedHistoricalCountryId = initialCountryId
    ? ''
    : (initialHistoricalCountryId ?? '')
  const seedHistoricalCountryIdRef = useRef(seedHistoricalCountryId)
  seedHistoricalCountryIdRef.current = seedHistoricalCountryId
  useEffect(() => {
    onValuesChangeRef.current?.({
      name: !!name?.trim(),
      gender: !!gender,
      countryId: !!primaryCountryId,
    })
  }, [name, gender, primaryCountryId])

  const [modernCountries, setModernCountries] = useState<CountryResponseDto[]>(
    [],
  )
  const [historicalCountries, setHistoricalCountries] = useState<
    HistoricalCountryResponseDto[]
  >([])
  /* 기간·구성원 수까지 받아 둔다 — 가문 드롭다운이 동명 분가를 가르는 보조 정보로 쓴다 */
  const [dynasties, setDynasties] = useState<DynastyOptionSource[]>([])
  const [religions, setReligions] = useState<
    Array<{ id: string; name: string }>
  >([])
  const [persons, setPersons] = useState<PersonResponseDto[]>([])
  /**
   * 수정 모드에서 detail 응답에 임베드된 가족 인물 캐시.
   * 인물 풀(persons)이 lazy 로드되기 전이라도 가족 카드를 정확히 그리기 위해.
   */
  const [editFamilyCache, setEditFamilyCache] = useState<{
    father?: PersonResponseDto
    mother?: PersonResponseDto
    adoptiveFather?: PersonResponseDto
    adoptiveMother?: PersonResponseDto
    spouses?: PersonResponseDto[]
    children?: PersonResponseDto[]
    ancestorIds?: string[]
    descendantIds?: string[]
    siblingIds?: string[]
  }>({})

  /** id → 인물 — 가족 카드 렌더용. persons 풀 + 수정 모드 캐시 합집합. */
  const personById = useMemo(() => {
    const m = new Map<string, PersonResponseDto>()
    persons.forEach((p) => m.set(p.id, p))
    if (editFamilyCache.father)
      m.set(editFamilyCache.father.id, editFamilyCache.father)
    if (editFamilyCache.mother)
      m.set(editFamilyCache.mother.id, editFamilyCache.mother)
    if (editFamilyCache.adoptiveFather)
      m.set(editFamilyCache.adoptiveFather.id, editFamilyCache.adoptiveFather)
    if (editFamilyCache.adoptiveMother)
      m.set(editFamilyCache.adoptiveMother.id, editFamilyCache.adoptiveMother)
    if (editFamilyCache.spouses) {
      for (const sp of editFamilyCache.spouses) {
        if (sp?.id) m.set(sp.id, sp)
      }
    }
    if (editFamilyCache.children) {
      for (const ch of editFamilyCache.children) {
        if (ch?.id) m.set(ch.id, ch)
      }
    }
    return m
  }, [persons, editFamilyCache])

  /** 가족 인라인 검색 옵션 원천 — 인물 풀 + 수정 모드 편집 캐시 합집합(즉시 표시). */
  const knownPersons = useMemo(
    () => Array.from(personById.values()),
    [personById],
  )

  /**
   * 가족 슬롯별 "최근 등록한 인물" 후보 — 현재 인물 + 이미 다른 슬롯에 들어간 인물을 제외.
   * 같은 인물을 두 슬롯에 동시 지정할 수 없으므로 모든 슬롯에서 동일 풀을 사용.
   */
  const recentCandidates = useMemo(() => {
    if (recentlyRegistered.length === 0) return []
    return recentlyRegistered.filter((p) => {
      if (p.id === editPersonId) return false
      if (p.id === fatherId) return false
      if (p.id === motherId) return false
      if (p.id === adoptiveFatherId) return false
      if (p.id === adoptiveMotherId) return false
      if (spouseRows.some((relation) => relation.spouseId === p.id))
        return false
      return true
    })
  }, [
    recentlyRegistered,
    editPersonId,
    fatherId,
    motherId,
    adoptiveFatherId,
    adoptiveMotherId,
    spouseRows,
  ])

  /** countryId → defaultNameDisplayOrder. 이름 미리보기 순서 결정용. */
  const countryNameOrderById = useMemo(() => {
    const m = new Map<string, 'korean' | 'western'>()
    modernCountries.forEach((c) => {
      const order = (c as { defaultNameDisplayOrder?: string | null })
        .defaultNameDisplayOrder
      m.set(c.id, order === 'western' ? 'western' : 'korean')
    })
    historicalCountries.forEach((c) => {
      // HistoricalCountry에는 자체 표시순서 필드가 없음 — 서버 해석(resolveCountryBlockForName)과
      // 동일하게 연결된 현대 국가(modernConnections[0] = parentModernCountryIds[0])의 기본값을 따른다.
      const parentId = c.parentModernCountryIds?.[0]
      const parentOrder = parentId ? m.get(parentId) : undefined
      m.set(c.id, parentOrder ?? 'korean')
    })
    return m
  }, [modernCountries, historicalCountries])

  /** 폼이 표시할 이름 미리보기 — 국가의 표시 순서 기준. */
  const namePreview = useMemo(() => {
    if (!name.trim() && !surname.trim() && !middleName.trim()) return ''
    // 개인 오버라이드가 있으면 우선, 'auto'면 국가 기본(없으면 동양식).
    const order =
      nameFormat !== 'auto'
        ? nameFormat
        : (countryNameOrderById.get(primaryCountryId) ?? 'korean')
    return getPersonDisplayName(
      {
        name,
        surname,
        middleName,
        country: { defaultNameDisplayOrder: order },
      },
      false,
    )
  }, [
    name,
    surname,
    middleName,
    primaryCountryId,
    countryNameOrderById,
    nameFormat,
  ])

  /** 향년 계산 — 둘 다 정상값일 때만. */
  const lifespanText = useMemo(() => {
    if (
      isBirthDateUnknown ||
      isAlive ||
      isDeathDateUnknown ||
      !birthYear.trim() ||
      !deathYear.trim()
    ) {
      return null
    }
    const by = parseInt(birthYear, 10)
    const dy = parseInt(deathYear, 10)
    if (isNaN(by) || isNaN(dy)) return null
    const age = calcLifespan(
      {
        era: birthEra,
        year: by,
        month: birthMonth ? parseInt(birthMonth, 10) : undefined,
        day: birthDay ? parseInt(birthDay, 10) : undefined,
      },
      {
        era: deathEra,
        year: dy,
        month: deathMonth ? parseInt(deathMonth, 10) : undefined,
        day: deathDay ? parseInt(deathDay, 10) : undefined,
      },
    )
    if (age == null) return null
    return `향년 ${age}세`
  }, [
    isBirthDateUnknown,
    isAlive,
    isDeathDateUnknown,
    birthEra,
    birthYear,
    birthMonth,
    birthDay,
    deathEra,
    deathYear,
    deathMonth,
    deathDay,
  ])

  /** SelectModal 형식 — '선택 안 함' 옵션을 맨 위에 prepend. */
  const dynastySelectOptions = useMemo(
    () => [
      { value: '', label: '선택 안 함' },
      ...buildDynastySearchOptions(dynasties),
    ],
    [dynasties],
  )
  const religionSelectOptions = useMemo(
    () => [
      { value: '', label: '선택 안 함' },
      ...religions.map((r) => ({ value: r.id, label: r.name })),
    ],
    [religions],
  )

  // ─── 데이터 로드 ────────────────────────────────────────────────────────────
  // 인물 풀(getAllPersons)은 가족 탭/선택 모달에서만 필요해 lazy 로드.
  // 인물 수가 늘어났을 때 모달 진입 비용을 낮춤.
  useEffect(() => {
    Promise.all([
      getAllCountries().catch(() => [] as CountryResponseDto[]),
      getAllHistoricalCountries().catch(
        () => [] as HistoricalCountryResponseDto[],
      ),
      dynastyApi.getAll().catch(() => []),
      getAllReligions().catch(() => []),
    ])
      .then(([modern, historical, dyn, rel]) => {
        setModernCountries(Array.isArray(modern) ? modern : [])
        setHistoricalCountries(Array.isArray(historical) ? historical : [])
        setDynasties(Array.isArray(dyn) ? (dyn as DynastyOptionSource[]) : [])
        setReligions(Array.isArray(rel) ? rel : [])
      })
      .catch(() => {})
  }, [])

  /** 인물 풀이 한 번이라도 로드되었는지 — 같은 모달 인스턴스 내 중복 호출 방지. */
  const personsLoadedRef = useRef(false)
  /**
   * 인물 풀(getAllPersons) 로드 — 가족(부/모/배우자) 인라인 검색 후보와 "+ 새 인물" 모달에 필요.
   * 가족 섹션이 상시 노출로 바뀌어 "접기 펼침" 시점 로드가 사라졌으므로, 코어 첫 페인트 뒤
   * idle에 한 번 당겨온다(아래 마운트 effect). 후보가 비어 기존 인물을 못 찾고 중복 생성하는 회귀 차단.
   */
  const loadPersons = useCallback(() => {
    if (personsLoadedRef.current) return
    personsLoadedRef.current = true
    getAllPersons()
      .then((pers) => {
        setPersons(Array.isArray(pers) ? pers : [])
      })
      .catch(() => {
        personsLoadedRef.current = false
      })
  }, [])

  // 마운트 후 idle에 인물 풀 프리로드 — essentials 첫 페인트/빠른 등록(15초) 경로를 막지 않도록 지연.
  useEffect(() => {
    const ric = window as typeof window & {
      requestIdleCallback?: (
        cb: () => void,
        opts?: { timeout: number },
      ) => number
      cancelIdleCallback?: (id: number) => void
    }
    if (typeof ric.requestIdleCallback === 'function') {
      const id = ric.requestIdleCallback(loadPersons, { timeout: 1500 })
      return () => ric.cancelIdleCallback?.(id)
    }
    const fallbackTimer = setTimeout(loadPersons, 300)
    return () => clearTimeout(fallbackTimer)
  }, [loadPersons])

  // idle 발화 전 "+ 새 인물" 등 인물 선택 모달을 열면 즉시 로드(레이스 폴백).
  useEffect(() => {
    if (
      showFatherModal ||
      showMotherModal ||
      showAdoptiveFatherModal ||
      showAdoptiveMotherModal ||
      showSpouseModal
    ) {
      loadPersons()
    }
  }, [
    showFatherModal,
    showMotherModal,
    showAdoptiveFatherModal,
    showAdoptiveMotherModal,
    showSpouseModal,
    loadPersons,
  ])

  useEffect(() => {
    // 수정 모드에서는 인물 데이터가 권위 — 부모가 흘려보낸 initialCountryId가 덮어쓰지 않게.
    if (editPersonId) return
    setCountryId(initialCountryId ?? '')
    setHistoricalCountryId(seedHistoricalCountryId)
    setCountryName('')
  }, [initialCountryId, seedHistoricalCountryId, editPersonId])

  useEffect(() => {
    return () => {
      if (thumbnailObjectUrl) URL.revokeObjectURL(thumbnailObjectUrl)
    }
  }, [thumbnailObjectUrl])

  /**
   * 폼 필드 단일 레지스트리 — snapshot/reset/restore가 모두 여기서 파생.
   * (countryId의 reset만 "또 등록" 국가 보존 로직이 있어 reset effect에서 별도 처리)
   */
  const formFields: FormFieldDesc[] = [
    makeFormField('name', () => name, setName, ''),
    makeFormField('surname', () => surname, setSurname, ''),
    makeFormField('middleName', () => middleName, setMiddleName, ''),
    makeFormField('nameFormat', () => nameFormat, setNameFormat, 'auto'),
    makeFormField('originalName', () => originalName, setOriginalName, ''),
    makeFormField(
      'surnameMeaning',
      () => surnameMeaning,
      setSurnameMeaning,
      '',
    ),
    makeFormField('nameMeaning', () => nameMeaning, setNameMeaning, ''),
    makeFormField(
      'middleNameMeaning',
      () => middleNameMeaning,
      setMiddleNameMeaning,
      '',
    ),
    makeFormField('gender', () => gender, setGender, ''),
    makeFormField(
      'isBirthDateUnknown',
      () => isBirthDateUnknown,
      setIsBirthDateUnknown,
      false,
    ),
    makeFormField(
      'isBirthDateApproximate',
      () => isBirthDateApproximate,
      setIsBirthDateApproximate,
      false,
    ),
    makeFormField(
      'isDeathDateApproximate',
      () => isDeathDateApproximate,
      setIsDeathDateApproximate,
      false,
    ),
    makeFormField('birthEra', () => birthEra, setBirthEra, 'AD'),
    makeFormField('birthYear', () => birthYear, setBirthYear, ''),
    makeFormField('birthMonth', () => birthMonth, setBirthMonth, ''),
    makeFormField('birthDay', () => birthDay, setBirthDay, ''),
    makeFormField(
      'isDeathDateUnknown',
      () => isDeathDateUnknown,
      setIsDeathDateUnknown,
      false,
    ),
    makeFormField('isAlive', () => isAlive, setIsAlive, false),
    makeFormField('deathEra', () => deathEra, setDeathEra, 'AD'),
    makeFormField('deathType', () => deathType, setDeathType, ''),
    makeFormField('deathCause', () => deathCause, setDeathCause, ''),
    makeFormField('deathNote', () => deathNote, setDeathNote, ''),
    makeFormField('birthNote', () => birthNote, setBirthNote, ''),
    makeFormField('biography', () => biography, setBiography, ''),
    makeFormField('deathYear', () => deathYear, setDeathYear, ''),
    makeFormField('deathMonth', () => deathMonth, setDeathMonth, ''),
    makeFormField('deathDay', () => deathDay, setDeathDay, ''),
    makeFormField(
      'floruitStartYear',
      () => floruitStartYear,
      setFloruitStartYear,
      '',
    ),
    makeFormField(
      'floruitEndYear',
      () => floruitEndYear,
      setFloruitEndYear,
      '',
    ),
    makeFormField('floruitEra', () => floruitEra, setFloruitEra, 'AD'),
    makeFormField('countryId', () => countryId, setCountryId, ''),
    makeFormField(
      'historicalCountryId',
      () => historicalCountryId,
      setHistoricalCountryId,
      '',
    ),
    makeFormField(
      'countryAffiliations',
      () => countryAffiliations,
      setCountryAffiliations,
      [],
    ),
    makeFormField('nicknameRows', () => nicknameRows, setNicknameRows, []),
    makeFormField('birthCityId', () => birthCityId, setBirthCityId, ''),
    makeFormField('deathCityId', () => deathCityId, setDeathCityId, ''),
    makeFormField('birthPlace', () => birthPlace, setBirthPlace, null),
    makeFormField('deathPlace', () => deathPlace, setDeathPlace, null),
    makeFormField('burialPlace', () => burialPlace, setBurialPlace, null),
    makeFormField(
      'birthHistoricalLabel',
      () => birthHistoricalLabel,
      setBirthHistoricalLabel,
      '',
    ),
    makeFormField(
      'deathHistoricalLabel',
      () => deathHistoricalLabel,
      setDeathHistoricalLabel,
      '',
    ),
    makeFormField(
      'burialHistoricalLabel',
      () => burialHistoricalLabel,
      setBurialHistoricalLabel,
      '',
    ),
    makeFormField('burialNote', () => burialNote, setBurialNote, ''),
    makeFormField('dynastyId', () => dynastyId, setDynastyId, ''),
    makeFormField('religionId', () => religionId, setReligionId, ''),
    makeFormField('fatherId', () => fatherId, setFatherId, ''),
    makeFormField('motherId', () => motherId, setMotherId, ''),
    makeFormField(
      'adoptiveFatherId',
      () => adoptiveFatherId,
      setAdoptiveFatherId,
      '',
    ),
    makeFormField(
      'adoptiveMotherId',
      () => adoptiveMotherId,
      setAdoptiveMotherId,
      '',
    ),
    makeFormField('illegitimate', () => illegitimate, setIllegitimate, false),
    makeFormField('birthOrder', () => birthOrder, setBirthOrder, ''),
    makeFormField(
      'genderBirthOrder',
      () => genderBirthOrder,
      setGenderBirthOrder,
      '',
    ),
    makeFormField('spouseRelations', () => spouseRows, setSpouseRows, []),
    makeFormField(
      'profileImageUrl',
      () => profileImageUrl,
      setProfileImageUrl,
      '',
    ),
  ]
  /** snapshot이 deps 없이도 최신 값을 읽도록 ref로 노출 (필드 추가 시 deps 누락 무관). */
  const formFieldsRef = useRef(formFields)
  formFieldsRef.current = formFields

  // ─── 신규/수정 진입 시 폼 초기화 또는 서버 로드 ───────────────────────────
  useEffect(() => {
    dirtyTrackingEnabledRef.current = false
    setIsDirty(false)
    setErrors({})
    setShowConflictReload(false)
    setAiLastSummary(null)
    setAiErrorMessage(null)
    setAiDiagnostics([])
    setAiUnmatchedHints({
      dynastyName: null,
      fatherName: null,
      motherName: null,
    })
    setAiUndoSnapshot(null)
    aiTenureSuggestionsRef.current = []
    aiRelationshipSuggestionsRef.current = []

    if (!editPersonId) {
      loadedBiographyRef.current = ''
      setEditLoadStatus('idle')
      // 등록 모드 전환 시 폼 초기화
      setNameMeaningsOpen(false)
      setLifeDetailsOpen(false)
      setExtraAffiliationsOpen(false)
      setFamilyOpen(false)
      // "또 등록" 흐름에서 직전 등록 주 국적(현대/역사 둘 다) 보존(`preserveCountryIdRef`).
      // 일반 reset에서는 initialCountryId(부모가 흘린 현대국가)으로 폴백.
      const preserved = preserveCountryIdRef.current
      const nextCountryId = preserved
        ? preserved.countryId
        : (initialCountryIdRef.current ?? '')
      const nextHistoricalCountryId = preserved
        ? preserved.historicalCountryId
        : seedHistoricalCountryIdRef.current
      preserveCountryIdRef.current = null
      // 폼 필드는 레지스트리에서 일괄 초기화 — 주 국적 두 필드만 보존 값으로 대체.
      formFieldsRef.current.forEach((field) =>
        field.key === 'countryId'
          ? setCountryId(nextCountryId)
          : field.key === 'historicalCountryId'
            ? setHistoricalCountryId(nextHistoricalCountryId)
            : field.reset(),
      )
      // 스냅샷 외 transient 상태는 명시 초기화.
      // countryName은 보존된 주 국적이 있으면 즉시 재계산 — 값이 동일하면
      // 이름 조회 effect가 재실행되지 않아 버튼이 '국가 선택'으로 비어 보임.
      const nextPrimary = nextCountryId || nextHistoricalCountryId
      setCountryName(
        nextPrimary
          ? (modernCountries.find((country) => country.id === nextPrimary)
              ?.name ??
              historicalCountries.find((country) => country.id === nextPrimary)
                ?.name ??
              '')
          : '',
      )
      setPendingThumbnailFile(null)
      setThumbnailObjectUrl(null)
      setThumbnailMarkedForRemoval(false)
      setEditFamilyCache({})
      // spouseRows는 폼 필드 레지스트리(makeFormField 'spouseRelations')가 일괄 리셋함.
      requestAnimationFrame(() => {
        dirtyTrackingEnabledRef.current = true
      })
      return
    }

    let cancelled = false
    setEditLoadStatus('loading')
    setPendingThumbnailFile(null)
    setThumbnailObjectUrl(null)
    setThumbnailMarkedForRemoval(false)
    getPersonDetailById(editPersonId)
      .then((p: any) => {
        if (cancelled || !p) return
        loadedUpdatedAtRef.current = p.updatedAt ?? null
        setName(p.name ?? '')
        setSurname(p.surname ?? '')
        setMiddleName(p.middleName ?? '')
        setNameFormat(
          p.nameDisplayOrder === 'western'
            ? 'western'
            : p.nameDisplayOrder === 'korean'
              ? 'korean'
              : 'auto',
        )
        setOriginalName(p.originalName ?? '')
        setSurnameMeaning(p.surnameMeaning ?? '')
        setNameMeaning(p.nameMeaning ?? '')
        setMiddleNameMeaning(p.middleNameMeaning ?? '')
        setNicknameRows(
          [...((p as any).nicknames ?? [])]
            .sort((a: any, b: any) => (a.priority ?? 0) - (b.priority ?? 0))
            .map((nick: any) => ({
              nickname: nick.nickname ?? '',
              // enum 정식화 이전 자유 문자열 방어 — 토큰으로 정규화
              type: normalizeNicknameType(nick.type),
              // ★ 이유 복원 필수 — 누락하면 무관 필드 저장 시 delete-recreate로 전 별칭 이유가 소실.
              reason: nick.reason ?? '',
            })),
        )
        setGender(p.gender ?? '')
        setProfileImageUrl(p.profileImageUrl ?? '')
        // 주 국적: 응답 historicalCountryId(FK)가 있으면 역사국가, 없으면 현대 countryId.
        // (countryId는 effective라 역사인물이면 역사PK가 담길 수 있으므로 historicalCountryId로 판별)
        if (p.historicalCountryId) {
          setHistoricalCountryId(p.historicalCountryId)
          setCountryId('')
        } else {
          setCountryId(p.countryId ?? '')
          setHistoricalCountryId('')
        }
        // 주 국적(priority 0 CITIZENSHIP)은 countryId/historicalCountryId가 담당 → 그 외 소속만 행으로 로드
        setCountryAffiliations(
          ((p as any).countryAffiliations ?? [])
            .filter(
              (a: any) =>
                !(
                  a.affiliationType === 'CITIZENSHIP' && (a.priority ?? 1) === 0
                ),
            )
            .map((a: any) =>
              makeAffiliationRow({
                affiliationType: a.affiliationType ?? 'CITIZENSHIP',
                countryId: a.countryId ?? undefined,
                historicalCountryId: a.historicalCountryId ?? undefined,
                countryLabel:
                  a.historicalCountry?.name ?? a.country?.name ?? '',
                // 구조화 날짜가 진실(기원전·서기 1000년 이전 포함) — 없으면 DATETIME에서
                startDate:
                  signedDateFromParts(
                    a.startEra,
                    a.startYear,
                    a.startMonth,
                    a.startDay,
                  ) ??
                  (isoToDateInput(a.startDate) || undefined),
                endDate:
                  signedDateFromParts(
                    a.endEra,
                    a.endYear,
                    a.endMonth,
                    a.endDay,
                  ) ??
                  (isoToDateInput(a.endDate) || undefined),
                note: a.note ?? undefined,
                // 정렬 메타 — 폼에 편집 UI는 없지만 보존해 왕복(미보존 시 서버가 전부 1로 재기록).
                priority: a.priority ?? undefined,
              }),
            ),
        )
        setBirthCityId(p.birthCityId ?? '')
        setDeathCityId(p.deathCityId ?? '')
        setBirthHistoricalLabel((p as any).birthPlaceHistoricalLabel ?? '')
        setDeathHistoricalLabel((p as any).deathPlaceHistoricalLabel ?? '')
        setBurialHistoricalLabel((p as any).burialPlaceHistoricalLabel ?? '')
        setBurialNote((p as any).burialNote ?? '')
        const loadedPlaces = (((p as any).places ?? []) as any[]).filter(
          (row) =>
            !(
              (row.role === 'BIRTH' ||
                row.role === 'DEATH' ||
                row.role === 'BURIAL') &&
              (row.estimateRole ?? 'PREFERRED') === 'PREFERRED'
            ),
        )
        setPreservedExtraPlaces(loadedPlaces)

        if ((p as any).birthPlace?.id) {
          const bp = (p as any).birthPlace
          setBirthPlace({
            placeId: bp.id,
            displayName: bp.modernAddress
              ? `${bp.name} (${bp.modernAddress})`
              : bp.name,
            shortName: bp.name,
            latitude: bp.latitude ?? null,
            longitude: bp.longitude ?? null,
            modernAddress: bp.modernAddress ?? null,
            googlePlaceId: bp.googlePlaceId ?? null,
            isManual: false,
          })
        } else if ((p as any).birthCity?.name) {
          setBirthPlace({
            cityId: p.birthCityId ?? undefined,
            adminDivisionId: (p as any).birthAdminDivisionId ?? undefined,
            displayName: (p as any).birthCity.name,
            shortName: (p as any).birthCity.name,
            region: (p as any).birthAdminDivision?.name ?? undefined,
          })
        } else if ((p as any).birthAdminDivision?.name) {
          setBirthPlace({
            adminDivisionId: (p as any).birthAdminDivisionId ?? undefined,
            displayName: (p as any).birthAdminDivision.name,
            shortName: (p as any).birthAdminDivision.name,
          })
        } else if ((p as any).birthPlaceText) {
          setBirthPlace({
            displayName: (p as any).birthPlaceText,
            shortName: (p as any).birthPlaceText,
            isManual: true,
          })
        } else {
          setBirthPlace(null)
        }

        if ((p as any).deathPlace?.id) {
          const dp = (p as any).deathPlace
          setDeathPlace({
            placeId: dp.id,
            displayName: dp.modernAddress
              ? `${dp.name} (${dp.modernAddress})`
              : dp.name,
            shortName: dp.name,
            latitude: dp.latitude ?? null,
            longitude: dp.longitude ?? null,
            modernAddress: dp.modernAddress ?? null,
            googlePlaceId: dp.googlePlaceId ?? null,
            isManual: false,
          })
        } else if ((p as any).deathCity?.name) {
          setDeathPlace({
            cityId: p.deathCityId ?? undefined,
            adminDivisionId: (p as any).deathAdminDivisionId ?? undefined,
            displayName: (p as any).deathCity.name,
            shortName: (p as any).deathCity.name,
            region: (p as any).deathAdminDivision?.name ?? undefined,
          })
        } else if ((p as any).deathAdminDivision?.name) {
          setDeathPlace({
            adminDivisionId: (p as any).deathAdminDivisionId ?? undefined,
            displayName: (p as any).deathAdminDivision.name,
            shortName: (p as any).deathAdminDivision.name,
          })
        } else if ((p as any).deathPlaceText) {
          setDeathPlace({
            displayName: (p as any).deathPlaceText,
            shortName: (p as any).deathPlaceText,
            isManual: true,
          })
        } else {
          setDeathPlace(null)
        }

        if ((p as any).burialPlace?.id) {
          const brp = (p as any).burialPlace
          setBurialPlace({
            placeId: brp.id,
            displayName: brp.modernAddress
              ? `${brp.name} (${brp.modernAddress})`
              : brp.name,
            shortName: brp.name,
            latitude: brp.latitude ?? null,
            longitude: brp.longitude ?? null,
            modernAddress: brp.modernAddress ?? null,
            googlePlaceId: brp.googlePlaceId ?? null,
            isManual: false,
          })
        } else {
          setBurialPlace(null)
        }
        setDynastyId(p.dynastyId ?? p.dynasty?.id ?? '')
        setReligionId(p.religionId ?? '')
        setFatherId(p.fatherId ?? p.father?.id ?? '')
        setMotherId(p.motherId ?? p.mother?.id ?? '')
        setAdoptiveFatherId(
          (p as any).adoptiveFatherId ?? (p as any).adoptiveFather?.id ?? '',
        )
        setAdoptiveMotherId(
          (p as any).adoptiveMotherId ?? (p as any).adoptiveMother?.id ?? '',
        )
        setIllegitimate(Boolean((p as any).illegitimate))
        setBirthOrder(
          (p as any).birthOrder != null ? String((p as any).birthOrder) : '',
        )
        setGenderBirthOrder(
          (p as any).genderBirthOrder != null
            ? String((p as any).genderBirthOrder)
            : '',
        )
        // 배우자 관계 전체(결혼 시작/종료일·서열·해소사유·귀속주체·다중 배우자 포함)를 반복 행으로 로드.
        // 날짜는 era+precision을 반영한 부분 정밀 부호 문자열('1526'·'-0044-03-15')로 복원 —
        // DATETIME의 01-01 채움·BC 크기값 저장을 폼에 노출하지 않는다.
        const spouseRels: SpouseFormRow[] = (p.spouseRelations ?? [])
          .filter((rel: any) => rel?.spouse?.id)
          .map((rel: any) => ({
            spouseId: String(rel.spouse.id),
            // 구조화 연/월/일 우선(BC·고대는 DateTime null), 레거시 행은 ISO+era+precision 폴백
            start: parsePartialDateString(
              partialDateFromStructured(
                rel.marriageStartYear,
                rel.marriageStartMonth,
                rel.marriageStartDay,
                rel.marriageStartEra,
              ) ||
                partialDateFromResponse(
                  rel.marriageStartDate,
                  rel.marriageStartEra,
                  rel.marriageStartPrecision,
                ),
            ),
            end: parsePartialDateString(
              partialDateFromStructured(
                rel.marriageEndYear,
                rel.marriageEndMonth,
                rel.marriageEndDay,
                rel.marriageEndEra,
              ) ||
                partialDateFromResponse(
                  rel.marriageEndDate,
                  rel.marriageEndEra,
                  rel.marriageEndPrecision,
                ),
            ),
            rank: rel.marriageRank ?? '',
            endReason: rel.marriageEndReason ?? '',
            rankHolderId: rel.rankHolderId ?? null,
            note: rel.note ?? null,
          }))
          // 서버가 서열→부호연도→id로 정렬해 주지만, 방어적으로 같은 키로 재정렬(스냅샷 draft 등
          // 서버 정렬을 안 거친 행 대비). 서열 명시가 이기고, 혼인 시작 미상은 뒤.
          .sort((rowA: SpouseFormRow, rowB: SpouseFormRow) => {
            const rankDiff =
              marriageRankOrder(rowA.rank) - marriageRankOrder(rowB.rank)
            if (rankDiff !== 0) return rankDiff
            const keyA = partialPartsSortKey(rowA.start)
            const keyB = partialPartsSortKey(rowB.start)
            if (keyA != null && keyB != null) return keyA - keyB
            if (keyA != null) return -1
            if (keyB != null) return 1
            return 0
          })
        setSpouseRows(spouseRels)
        // detail 응답의 임베디드 인물을 가족 캐시에 보관 — 인물 풀 lazy 로드 전에도 카드 정확.
        const detailSpouses = (p.spouseRelations ?? [])
          .map((rel: any) => rel?.spouse)
          .filter((sp: any): sp is PersonResponseDto => Boolean(sp?.id))
        const detailAncestorIds: string[] = []
        for (const parentNode of [
          p.father,
          p.mother,
          (p as any).adoptiveFather,
          (p as any).adoptiveMother,
        ]) {
          if (!parentNode) continue
          for (const gp of [
            parentNode.father,
            parentNode.mother,
            parentNode.adoptiveFather,
            parentNode.adoptiveMother,
          ]) {
            if (gp?.id && gp.id !== editPersonId) detailAncestorIds.push(gp.id)
          }
        }
        const detailChildren = ((p as any).children ?? []).filter(
          (c: any): c is PersonResponseDto => Boolean(c?.id),
        )
        const detailDescendantIds: string[] = detailChildren.map((c: any) =>
          String(c.id),
        )
        const detailSiblingIds: string[] = ((p as any).siblings ?? [])
          .map((s: any) => s?.id)
          .filter((sid: any): sid is string => Boolean(sid))
        setEditFamilyCache({
          father: p.father ?? undefined,
          mother: p.mother ?? undefined,
          adoptiveFather: (p as any).adoptiveFather ?? undefined,
          adoptiveMother: (p as any).adoptiveMother ?? undefined,
          spouses: detailSpouses,
          children: detailChildren,
          ancestorIds: [...new Set(detailAncestorIds)],
          descendantIds: [...new Set(detailDescendantIds)],
          siblingIds: [...new Set(detailSiblingIds)],
        })
        if (p.birthYear != null || p.birthDate) {
          if (p.birthYear != null) {
            setBirthEra((p.birthEra as Era) ?? 'AD')
            setBirthYear(String(p.birthYear))
            setBirthMonth(p.birthMonth != null ? String(p.birthMonth) : '')
            setBirthDay(p.birthDay != null ? String(p.birthDay) : '')
          } else if (p.birthDate) {
            const b = parseDateString(p.birthDate)
            setBirthEra(b.era)
            setBirthYear(String(b.year))
            setBirthMonth(b.month != null ? String(b.month) : '')
            setBirthDay(b.day != null ? String(b.day) : '')
          }
          setIsBirthDateUnknown(false)
        } else setIsBirthDateUnknown(true)
        if (p.deathYear != null || p.deathDate) {
          if (p.deathYear != null) {
            setDeathEra((p.deathEra as Era) ?? 'AD')
            setDeathYear(String(p.deathYear))
            setDeathMonth(p.deathMonth != null ? String(p.deathMonth) : '')
            setDeathDay(p.deathDay != null ? String(p.deathDay) : '')
          } else if (p.deathDate) {
            const d = parseDateString(p.deathDate)
            setDeathEra(d.era)
            setDeathYear(String(d.year))
            setDeathMonth(d.month != null ? String(d.month) : '')
            setDeathDay(d.day != null ? String(d.day) : '')
          }
          setIsDeathDateUnknown(false)
          setIsAlive(false)
        } else {
          const alive = (p as any).isAlive === true
          const deathUnknown = (p as any).isDeathDateUnknown === true
          setIsAlive(alive)
          setIsDeathDateUnknown(!alive && deathUnknown)
        }
        setDeathType((p as any).deathType ?? '')
        setDeathCause((p as any).deathCause ?? '')
        setDeathNote((p as any).deathNote ?? '')
        setBirthNote((p as any).birthNote ?? '')
        loadedBiographyRef.current =
          typeof p.biography === 'string' ? p.biography : ''
        setBiography(loadedBiographyRef.current)
        setIsBirthDateApproximate((p as any).isBirthDateApproximate ?? false)
        setIsDeathDateApproximate((p as any).isDeathDateApproximate ?? false)
        // 활동시기(floruit)
        setFloruitStartYear(
          (p as any).floruitStartYear != null
            ? String((p as any).floruitStartYear)
            : '',
        )
        setFloruitEndYear(
          (p as any).floruitEndYear != null
            ? String((p as any).floruitEndYear)
            : '',
        )
        setFloruitEra(((p as any).floruitEra as Era) ?? 'AD')
        // 수정 모드: 값이 존재하는 부가 섹션은 자동으로 펼쳐 둔다.
        const hasNameDetails =
          (p.originalName && String(p.originalName).trim()) ||
          (p.surnameMeaning && String(p.surnameMeaning).trim()) ||
          (p.nameMeaning && String(p.nameMeaning).trim()) ||
          (p.middleNameMeaning && String(p.middleNameMeaning).trim()) ||
          ((p as any).nicknames && (p as any).nicknames.length > 0)
        setNameMeaningsOpen(Boolean(hasNameDetails))
        const hasLifeDetails = Boolean(
          p.birthCityId ||
          p.deathCityId ||
          (p as any).birthCity?.name ||
          (p as any).deathCity?.name ||
          (p as any).birthAdminDivision?.name ||
          (p as any).deathAdminDivision?.name ||
          (p as any).birthPlaceText ||
          (p as any).deathPlaceText ||
          ((p as any).birthNote && String((p as any).birthNote).trim()) ||
          ((p as any).deathCause && String((p as any).deathCause).trim()) ||
          ((p as any).deathNote && String((p as any).deathNote).trim()),
        )
        setLifeDetailsOpen(hasLifeDetails)
        const extraAffs = ((p as any).countryAffiliations ?? []).filter(
          (a: any) =>
            !(a.affiliationType === 'CITIZENSHIP' && (a.priority ?? 1) === 0),
        )
        setExtraAffiliationsOpen(extraAffs.length > 0)
        const hasFamily = Boolean(
          p.fatherId ||
          p.father?.id ||
          p.motherId ||
          p.mother?.id ||
          (p as any).adoptiveFatherId ||
          (p as any).adoptiveFather?.id ||
          (p as any).adoptiveMotherId ||
          (p as any).adoptiveMother?.id ||
          (p as any).illegitimate ||
          (p as any).birthOrder != null ||
          (p as any).genderBirthOrder != null ||
          spouseRels.length > 0,
        )
        setFamilyOpen(hasFamily)
        setEditLoadStatus('loaded')
        // 409 '최신 내용 불러오기'로 촉발된 재하이드레이션이면 성공을 알린다(무反응 방지).
        if (reloadAfterConflictPendingRef.current) {
          reloadAfterConflictPendingRef.current = false
          notify.success('최신 내용을 불러왔습니다.')
        }
      })
      .catch(() => {
        if (cancelled) return
        setEditLoadStatus('error')
        notify.error('인물 정보를 불러오지 못했습니다.')
      })
      .finally(() => {
        if (cancelled) return
        requestAnimationFrame(() => {
          dirtyTrackingEnabledRef.current = true
        })
      })
    return () => {
      cancelled = true
    }
    // initialCountryId는 ref(initialCountryIdRef)로 읽어 deps에서 제외 — 편집 로드 effect가
    // initialCountryId 변동만으로 재실행돼 수정 중 미저장 입력을 서버값으로 덮어쓰는 것을 방지.
  }, [editPersonId, resetCounter])

  useEffect(() => {
    if (
      !primaryCountryId ||
      (!modernCountries.length && !historicalCountries.length)
    )
      return
    if (countryId) {
      const modern = modernCountries.find(
        (country) => country.id === countryId || country.name === countryId,
      )
      if (modern) {
        if (countryId !== modern.id) setCountryId(modern.id)
        setCountryName(modern.name)
        return
      }
      const historical = historicalCountries.find(
        (country) => country.id === countryId || country.name === countryId,
      )
      if (historical) {
        setCountryId('')
        setHistoricalCountryId(historical.id)
        setCountryName(historical.name ?? '')
        return
      }
      if (
        !editPersonId &&
        modernCountries.length > 0 &&
        historicalCountries.length > 0
      ) {
        setCountryId('')
        setCountryName('')
      }
    } else if (historicalCountryId) {
      const historical = historicalCountries.find(
        (country) =>
          country.id === historicalCountryId ||
          country.name === historicalCountryId,
      )
      if (historical) {
        if (historicalCountryId !== historical.id)
          setHistoricalCountryId(historical.id)
        setCountryName(historical.name ?? '')
      } else if (
        !editPersonId &&
        modernCountries.length > 0 &&
        historicalCountries.length > 0
      ) {
        setHistoricalCountryId('')
        setCountryName('')
      }
    }
  }, [
    countryId,
    historicalCountryId,
    primaryCountryId,
    modernCountries,
    historicalCountries,
    editPersonId,
  ])

  // ─── Draft (localStorage) ──────────────────────────────────────────────────
  // 레지스트리에서 직렬화 — 필드별 deps 나열 없이 항상 최신 값을 읽는다(formFieldsRef).
  const buildDraftSnapshot = useCallback((): PersonDraftSnapshot => {
    const snap: Record<string, unknown> = {}
    for (const field of formFieldsRef.current) snap[field.key] = field.get()
    return snap as PersonDraftSnapshot
  }, [])

  const draft = usePersonDraft<PersonDraftSnapshot>({
    scopeId: draftScopeId,
    getSnapshot: buildDraftSnapshot,
    // 임시저장은 신규 등록 전용 — 수정 모드에서 옛 draft가 되살아나 서버 데이터를
    // 덮어쓰는 위험 차단(셸 draftEnabled={!isEdit} 정책과 일치).
    enabled: !isEditMode && isDirty && !isSubmitting,
  })

  // dirty 변경 시 throttled save 트리거
  useEffect(() => {
    if (isDirty) draft.scheduleSave()
  }, [isDirty, draft])

  // 진입 시(또는 수정 데이터 로딩 후) 저장된 draft 발견되면 배너 표시
  const draftPeekedRef = useRef<string | null>(null)
  useEffect(() => {
    // 수정 모드는 draft 비활성 — 옛 임시본 배너/복원으로 서버 데이터를 덮지 않게 skip.
    if (isEditMode) return
    if (isLoadingEdit) return
    if (draftPeekedRef.current === draftScopeId) return
    if (resumeDraft) {
      // 마운트 때의 폼 초기화 effect가 끝난 다음 프레임에 채운다(바로 채우면 초기화가 덮는다)
      const frame = requestAnimationFrame(() => {
        draftPeekedRef.current = draftScopeId
        resumeDraftRef.current()
      })
      return () => cancelAnimationFrame(frame)
    }
    draftPeekedRef.current = draftScopeId
    const env = draft.peekDraft()
    if (env && env.savedAt) {
      setPendingDraftSavedAt(env.savedAt)
    }
  }, [draftScopeId, isLoadingEdit, draft, isEditMode, resumeDraft])

  const restoreDraft = (options?: { silent?: boolean }) => {
    const env = draft.peekDraft()
    if (!env) {
      setPendingDraftSavedAt(null)
      return
    }
    const d = env.data
    // dirty 추적 일시 정지 — 한 번에 setState 채우는 동안.
    dirtyTrackingEnabledRef.current = false
    // 폼 필드는 레지스트리에서 일괄 복원 (누락 키는 각 필드 기본값).
    formFieldsRef.current.forEach((field) =>
      field.restore((d as Record<string, unknown>)[field.key]),
    )
    const raw = d as Record<string, any>
    if (
      raw.originalName ||
      raw.surnameMeaning ||
      raw.nameMeaning ||
      raw.middleNameMeaning ||
      (Array.isArray(raw.nicknameRows) && raw.nicknameRows.length > 0)
    ) {
      setNameMeaningsOpen(true)
    }
    if (
      raw.birthCityId ||
      raw.deathCityId ||
      raw.birthPlace ||
      raw.deathPlace ||
      raw.birthNote ||
      raw.deathCause ||
      raw.deathNote
    ) {
      setLifeDetailsOpen(true)
    }
    if (
      Array.isArray(raw.countryAffiliations) &&
      raw.countryAffiliations.length > 0
    ) {
      setExtraAffiliationsOpen(true)
    }
    if (
      raw.fatherId ||
      raw.motherId ||
      raw.adoptiveFatherId ||
      raw.adoptiveMotherId ||
      raw.illegitimate ||
      raw.birthOrder ||
      raw.genderBirthOrder ||
      (Array.isArray(raw.spouseRelations) && raw.spouseRelations.length > 0)
    ) {
      setFamilyOpen(true)
    }
    setPendingDraftSavedAt(null)
    requestAnimationFrame(() => {
      dirtyTrackingEnabledRef.current = true
      // 복원 직후엔 dirty=false. 사용자가 복원 후 추가 입력 없이 닫으면
      // 다시 confirm을 띄울 필요 없음.
      setIsDirty(false)
    })
    draftResumedRef.current = true
    if (!options?.silent) notify.success('임시 저장된 내용을 복원했습니다.')
  }

  /** 임시저장을 폼에 되살린 적이 있나 — 되살린 직후엔 dirty가 아니어도 옮길 내용이 있다 */
  const draftResumedRef = useRef(false)

  const resumeDraftRef = useRef<() => void>(() => undefined)
  resumeDraftRef.current = () => {
    if (draft.peekDraft()) restoreDraft({ silent: true })
    if (typeof resumeDraft !== 'object') return
    aiTenureSuggestionsRef.current = resumeDraft.tenures
    aiRelationshipSuggestionsRef.current = resumeDraft.relationships
    if (resumeDraft.photo) {
      setPendingThumbnailFile(resumeDraft.photo)
      setThumbnailObjectUrl(URL.createObjectURL(resumeDraft.photo))
    }
  }

  const discardDraftRef = useRef<() => void>(() => undefined)
  discardDraftRef.current = () => {
    draftResumedRef.current = false
    draft.discardDraft()
    setPendingDraftSavedAt(null)
  }

  const prepareHandoffRef = useRef<() => PersonRegisterHandoff | null>(
    () => null,
  )
  prepareHandoffRef.current = () => {
    if (isEditMode) return null
    if (!isDirty && !draftResumedRef.current && !pendingThumbnailFile) {
      return null
    }
    draft.saveNow()
    return {
      photo: pendingThumbnailFile,
      tenures: aiTenureSuggestionsRef.current,
      relationships: aiRelationshipSuggestionsRef.current,
    }
  }

  const dismissDraft = () => {
    draft.discardDraft()
    setPendingDraftSavedAt(null)
  }

  // ─── 핸들러 ────────────────────────────────────────────────────────────────
  /**
   * "또 등록" 흐름에서 다음 라운드에 보존할 국가 ID — reset effect가 이 값을 읽어
   * `initialCountryId` 대신 사용. 사용자가 모달 처음 열 때 initialCountryId가
   * 비어있어도 직전 등록 국가가 자동으로 유지된다.
   */
  const preserveCountryIdRef = useRef<{
    countryId: string
    historicalCountryId: string
  } | null>(null)

  /** 등록 성공 다이얼로그 — "다른 인물 등록" 선택 시 폼 리셋, 모달은 유지(직전 주 국적 보존). */
  const handleRegisterAnother = () => {
    setShowRegisterAgainDialog(false)
    setLastCreatedPerson(null)
    preserveCountryIdRef.current =
      countryId || historicalCountryId
        ? { countryId, historicalCountryId }
        : null
    setResetCounter((prev) => prev + 1)
    // 리셋 리렌더 후 성(첫 필드)으로 포커스를 되돌려 바로 다음 인물 입력을 시작하게 한다.
    // (셸 first-focus는 isOpen 변화에만 반응하고 모달은 계속 열려 있어 재-포커스하지 않는다.)
    requestAnimationFrame(() => {
      document.getElementById(fid('surname'))?.focus()
    })
  }

  /** 핸들(registerAnother)이 늘 최신 국적을 읽도록 — 핸들 effect는 국적 변화에 다시 돌지 않는다 */
  const registerAnotherRef = useRef(handleRegisterAnother)
  registerAnotherRef.current = handleRegisterAnother

  /**
   * 등록 성공 다이얼로그 — "닫기" 선택 시 비로소 닫기/이동 실행.
   * onSuccess가 있으면 위임(모달=닫기, 페이지=목록 이동), 없으면 onCancel.
   * 상세 이동은 별도 액션(onViewDetail·handleViewCreatedDetail)이 전담한다.
   * create 직후에는 onCreated(캐시 무효화 전용)만 호출되므로 다이얼로그가 살아 있다.
   */
  const handleClosePostSuccess = () => {
    setShowRegisterAgainDialog(false)
    const createdId = lastCreatedPerson?.id
    setLastCreatedPerson(null)
    if (createdId && onSuccess) onSuccess(createdId)
    else onCancel()
  }

  /**
   * 등록 성공 다이얼로그 — "상세 보기" 선택 시 방금 등록한 인물 상세로 이동.
   * 이동 자체는 호출부(onViewDetail)가 수행 — 폼은 라우터를 알지 않는다.
   */
  const handleViewCreatedDetail = () => {
    setShowRegisterAgainDialog(false)
    const createdId = lastCreatedPerson?.id
    setLastCreatedPerson(null)
    // createdId가 없는 이론상 경로에선 이동 대신 기존 닫기 계약으로 폴백(다이얼로그가 남지 않게).
    if (createdId && onViewDetail) onViewDetail(createdId)
    else if (createdId && onSuccess) onSuccess(createdId)
    else onCancel()
  }

  /**
   * 409(CC1) 충돌 후 '최신 내용 불러오기' — resetCounter를 올려 편집 로드 effect를 재실행하면
   * 서버 최신값으로 재하이드레이션되고 loadedUpdatedAtRef(토큰)도 그 경로에서 갱신된다.
   * (재하이드레이션은 사용자의 미저장 편집을 버리지만, 충돌 상황의 정직한 해소다.)
   */
  const handleReloadAfterConflict = async () => {
    // 재하이드레이션은 사용자의 미저장 편집을 통째로 버린다 — dirty면 되돌릴 수 없는 손실
    // 이므로 확인 게이트. (충돌 상황의 정직한 해소지만, 무성 폐기는 막는다.)
    if (isDirty) {
      const ok = await confirm({
        title: '최신 내용 불러오기',
        message:
          '지금 입력한 변경 사항은 사라지고 서버의 최신 내용으로 다시 불러옵니다. 계속할까요?',
        confirmLabel: '불러오기',
      })
      if (!ok) return
    }
    reloadAfterConflictPendingRef.current = true
    setShowConflictReload(false)
    setResetCounter((prev) => prev + 1)
  }

  const clearFieldError = useCallback((key: string) => {
    setErrors((prev) => {
      if (!prev[key]) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
  }, [])

  const handleCountrySelect = (c: {
    id: string
    name: string
    isHistorical: boolean
  }) => {
    // 상호배타: 현대/역사 중 한쪽만 세팅하고 반대 필드는 비운다.
    if (c.isHistorical) {
      setHistoricalCountryId(c.id)
      setCountryId('')
    } else {
      setCountryId(c.id)
      setHistoricalCountryId('')
    }
    setCountryName(c.name)
    clearFieldError('countryId')
    markDirty()
    // 출생지·사망지는 국적이 바뀌어도 그대로 둔다 — 장소 제안이 국가 구분 없이 검색되고
    // DB 장소는 제 나라를 스스로 갖는다(해외 출생 인물). 예전엔 '이전 국가의 ID에 묶였다'며 비웠다.
  }

  /*
   * 국적 — 모달 왕복 대신 칸 안에서 검색하는 드롭다운. 값은 'm:<현대 id>' / 'h:<역사 id>'로 두 FK를 한 칸에.
   * 검색은 국가 피커와 같은 필드(이름·영문명·현지명·ISO), 역사국가는 존속기간을 옆에 적어 동명을 가른다.
   * 생몰년이 있으면 그 시기에 존속한 역사국가를 앞으로 끌어올린다(제외는 없다 — 망명·사후 추존 등 경계 사례).
   * 생몰년이 1945년 이전이면 역사국가 묶음을, 아니면 현대 국가 묶음을 먼저 보인다(국가 피커의 첫 탭 규칙과 같다).
   */
  const nationalityValue = encodeCountryValue({
    countryId,
    historicalCountryId,
  })
  /** 생몰년 시기 힌트 — 국적·소속 드롭다운이 그 시기 역사국가를 앞으로 */
  const lifespanHint = useMemo(
    () => ({
      startYear: signedYearOf(birthEra, birthYear),
      endYear: signedYearOf(deathEra, deathYear),
    }),
    [birthEra, birthYear, deathEra, deathYear],
  )
  const nationalityOptions = useMemo(
    () =>
      buildCountrySearchOptions(
        modernCountries,
        historicalCountries,
        lifespanHint,
      ),
    [modernCountries, historicalCountries, lifespanHint],
  )

  /**
   * 가족 후보 묶음의 기준 출생연도 — 본인 생몰년, 없으면 이미 고른 부모(+30)·배우자(동갑)에서 어림.
   * 생몰 미상 인물을 아버지부터 고를 때 어머니·배우자 후보가 이름순으로만 나열되던 틈.
   */
  const familyBirthAnchor = useMemo(
    () =>
      estimateBirthAnchor(lifespanHint.startYear, {
        father: fatherId ? personById.get(fatherId) : null,
        mother: motherId ? personById.get(motherId) : null,
        spouses: spouseRows.map((row) =>
          row.spouseId ? personById.get(row.spouseId) : null,
        ),
      }),
    [lifespanHint.startYear, fatherId, motherId, spouseRows, personById],
  )

  /**
   * 가문이 비었고 아버지에게 가문이 있으면 그 가문을 제안 — 왕족 등록에서 가장 많이 되풀이되는 입력.
   * 자동으로 채우지 않는다(외가 계승·분가 창설·서자 등 아버지와 다른 경우가 있다). 어머니 가문은 보통
   * 친정 가문이라 제안하지 않는다.
   */
  const dynastySuggestion = useMemo(() => {
    if (dynastyId || !fatherId) return null
    const fatherDynastyId = personById.get(fatherId)?.dynastyId
    if (!fatherDynastyId) return null
    const option = dynastySelectOptions.find(
      (candidate) => candidate.value === fatherDynastyId,
    )
    return option
      ? {
          value: option.value,
          label: option.label,
          meta: option.meta,
          basis: '아버지',
        }
      : null
  }, [dynastyId, fatherId, personById, dynastySelectOptions])

  /** 가문 칸 '새로 등록' — 검색어를 이름으로 최소 가문을 만들고 바로 지정(기간·문장은 가문 페이지에서) */
  const handleCreateDynasty = useCallback(
    async (name: string) => {
      const trimmed = name.trim()
      if (!trimmed) return
      const ok = await confirm({
        title: '새 가문 등록',
        message: `'${trimmed}' 가문을 새로 등록하고 이 인물에 지정할까요? 존속 기간·문장 등은 가문 페이지에서 채울 수 있습니다.`,
        confirmLabel: '등록',
      })
      if (!ok) return
      try {
        const created = (await dynastyApi.create({
          name: trimmed,
        })) as unknown as DynastyOptionSource
        if (!created?.id) throw new Error('no id')
        setDynasties((prev) => [...prev, created])
        setDynastyId(created.id)
        markDirty()
        queryClient.invalidateQueries({ queryKey: ['dynasties'] })
        notify.success(`'${trimmed}' 가문을 등록했습니다.`)
      } catch {
        notify.error('가문을 등록하지 못했습니다.')
      }
    },
    [markDirty, queryClient],
  )

  /**
   * 장소 후보 — 다른 인물들이 적은 출생지·사망지(직접 입력 텍스트). DB 도시가 3개뿐이라 이게 가장 쓸모 있는 후보다
   * (2026-11 실측: 출생지 250명·사망지 332명, 서로 다른 지명 226종). 같은 국적 인물 것을 앞에, 그다음 많이 쓴 순.
   */
  const placeHistory = useMemo(() => {
    const byText = new Map<
      string,
      { text: string; count: number; inScope: number }
    >()
    for (const person of persons) {
      if (person.id === editPersonId) continue
      const sameNationality =
        !!primaryCountryId &&
        (person.countryId === primaryCountryId ||
          person.historicalCountryId === primaryCountryId)
      for (const raw of [person.birthPlaceText, person.deathPlaceText]) {
        const text = raw?.trim()
        if (!text) continue
        const entry = byText.get(text) ?? { text, count: 0, inScope: 0 }
        entry.count += 1
        if (sameNationality) entry.inScope += 1
        byText.set(text, entry)
      }
    }
    return [...byText.values()]
      .sort(
        (left, right) =>
          Number(right.inScope > 0) - Number(left.inScope > 0) ||
          right.count - left.count ||
          left.text.localeCompare(right.text, 'ko'),
      )
      .map(({ text, count }) => ({ text, count }))
  }, [persons, editPersonId, primaryCountryId])

  const handleNationalityChange = (next: string) => {
    if (!next) {
      setCountryId('')
      setHistoricalCountryId('')
      setCountryName('')
      markDirty()
      return
    }
    const picked = nationalityOptions.find((option) => option.value === next)
    if (picked)
      handleCountrySelect({
        id: picked.id,
        name: picked.name,
        isHistorical: picked.isHistorical,
      })
  }

  /**
   * 사망 상태 3-way 전환 — alive / deceased / unknown.
   * - alive: 사망일 비움. 사망 상세(유형·원인·메모) 값은 보존(취소 복구용); payload에서 nullify.
   * - deceased: 사망일 미상=false. 신규 등록 + 출생일 있음 + 사망일 비어 있으면 사망일 모달 자동.
   * - unknown: 사망일 미상=true, 입력된 사망일 비움.
   */
  const setDeathStatus = (status: 'alive' | 'deceased' | 'unknown') => {
    if (status === 'alive') {
      if (isAlive) return
      setIsAlive(true)
      setIsDeathDateUnknown(false)
      setIsDeathDateApproximate(false) // 생존/미상 전환 시 stale 추정 정리(미상↔추정 배타)
      setDeathYear('')
      setDeathMonth('')
      setDeathDay('')
      clearFieldError('death')
      markDirty()
      return
    }
    if (status === 'deceased') {
      if (!isAlive && !isDeathDateUnknown) return
      setIsAlive(false)
      setIsDeathDateUnknown(false)
      markDirty()
      // 사망일 인라인 필드가 출생일 옆에 상시 노출되므로 자동 모달을 띄우지 않는다
      // (달력 경로의 '깜짝 200ms 모달'을 없애 인라인/달력 두 경로의 조작감을 일치).
      return
    }
    // unknown
    if (!isAlive && isDeathDateUnknown) return
    setIsAlive(false)
    setIsDeathDateUnknown(true)
    setIsDeathDateApproximate(false) // 일자 미상↔추정 배타
    setDeathYear('')
    setDeathMonth('')
    setDeathDay('')
    clearFieldError('death')
    markDirty()
  }

  /** 사망지를 출생지와 동일하게 빠르게 채움. */
  const handleCopyBirthToDeathPlace = () => {
    if (!birthPlace) return
    // 기존 사망지가 있으면 되돌리기 토스트로 덮어쓰기를 복구 가능하게(무성 손실 방지).
    const prevDeathPlace = deathPlace
    const prevDeathCityId = deathCityId
    setDeathPlace(birthPlace)
    setDeathCityId(birthPlace.cityId ?? '')
    markDirty()
    if (prevDeathPlace) {
      notify.action(
        '사망지를 출생지로 덮어썼습니다',
        {
          label: '되돌리기',
          onClick: () => {
            setDeathPlace(prevDeathPlace)
            setDeathCityId(prevDeathCityId)
          },
        },
        { duration: 6000 },
      )
    } else {
      notify.success('출생지를 사망지로 복사했습니다.')
    }
  }

  const handleBirthDateSelect = (date: string) => {
    const { era, year, month, day } = parseDateString(date)
    const yStr = year.toString()
    const mStr = month.toString()
    const dStr = day.toString()
    setBirthEra(era)
    setBirthYear(yStr)
    setBirthMonth(mStr)
    setBirthDay(dStr)
    setShowBirthDateModal(false)
    markDirty()
    // 인라인 검증 — 새 출생일 + 기존 사망일 조합으로 즉시 피드백.
    const errs = computeBirthDeathErrors(
      { era, year: yStr, month: mStr, day: dStr, unknown: isBirthDateUnknown },
      {
        era: deathEra,
        year: deathYear,
        month: deathMonth,
        day: deathDay,
        unknown: isDeathDateUnknown,
        alive: isAlive,
      },
    )
    setOrClearError('birth', errs.birth)
    setOrClearError('death', errs.death)
    // 사망일 자동 모달 제거 — 인라인 사망일 필드가 늘 보이므로 깜짝 모달은 불필요·불일치.
  }

  const handleDeathDateSelect = (date: string) => {
    const { era, year, month, day } = parseDateString(date)
    const yStr = year.toString()
    const mStr = month.toString()
    const dStr = day.toString()
    setDeathEra(era)
    setDeathYear(yStr)
    setDeathMonth(mStr)
    setDeathDay(dStr)
    setShowDeathDateModal(false)
    markDirty()
    const errs = computeBirthDeathErrors(
      {
        era: birthEra,
        year: birthYear,
        month: birthMonth,
        day: birthDay,
        unknown: isBirthDateUnknown,
      },
      {
        era,
        year: yStr,
        month: mStr,
        day: dStr,
        unknown: isDeathDateUnknown,
        alive: isAlive,
      },
    )
    setOrClearError('birth', errs.birth)
    setOrClearError('death', errs.death)
  }

  const acceptThumbnailFile = (file: File) => {
    try {
      validateImageFile(file)
      setThumbnailObjectUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev)
        return URL.createObjectURL(file)
      })
      setPendingThumbnailFile(file)
      setThumbnailMarkedForRemoval(false)
      markDirty()
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : '이미지를 선택할 수 없습니다.',
      )
    }
  }

  // 폼 영역에서 paste 시 이미지 자동 붙여넣기.
  // form element 단위로 listen — document 글로벌 listener는 다른 모달이 동시에 열려 있을 때 충돌.
  useEffect(() => {
    const formEl = formRef.current
    if (!formEl) return
    const onPaste = (e: ClipboardEvent) => {
      // 텍스트 입력 영역(input/textarea/contenteditable) 내부 paste는 무시 — 사용자 텍스트 입력 우선.
      const target = e.target as HTMLElement | null
      if (!target) return
      const tag = target.tagName?.toLowerCase()
      if (tag === 'input' || tag === 'textarea' || target.isContentEditable) {
        return
      }
      const items = e.clipboardData?.items
      if (!items) return
      for (let i = 0; i < items.length; i++) {
        const it = items[i]
        if (it.kind === 'file' && it.type.startsWith('image/')) {
          const file = it.getAsFile()
          if (file) {
            acceptThumbnailFile(file)
            e.preventDefault()
            break
          }
        }
      }
    }
    formEl.addEventListener('paste', onPaste)
    return () => formEl.removeEventListener('paste', onPaste)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ⌘Enter / Ctrl+Enter — 폼 어디에서나 빠른 제출. 긴 폼이라 푸터까지 마우스 이동 부담 ↓.
  const formRef = useRef<HTMLFormElement | null>(null)
  /** '등록 후 계속' 버튼·단축키(⇧⌘↵)로 저장했을 때 확인 다이얼로그 없이 즉시 다음 등록으로 이어간다 */
  const continueAfterSaveRef = useRef(false)
  /** 소속(affiliation) 행의 시작/종료일 피커 열림 여부 — 자식 섹션이 콜백으로 보고. */
  const [affDateModalOpen, setAffDateModalOpen] = useState(false)
  /** 배우자 혼인일 피커 열림 여부 — 가족 섹션이 콜백으로 보고(⌘Enter 조기 제출 차단용). */
  const [spouseDateModalOpen, setSpouseDateModalOpen] = useState(false)
  // 날짜·국가·인물·가문·종교 선택 모달 또는 등록완료 다이얼로그가 떠 있으면
  // ⌘Enter가 그 모달의 입력 중 폼을 제출해버리지 않도록 단축키를 막는다.
  const anyModalOpen =
    aiLoading ||
    showBirthDateModal ||
    showDeathDateModal ||
    showFatherModal ||
    showMotherModal ||
    showAdoptiveFatherModal ||
    showAdoptiveMotherModal ||
    showSpouseModal ||
    affDateModalOpen ||
    spouseDateModalOpen ||
    showRegisterAgainDialog
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        const f = formRef.current
        if (!f) return
        // submitting/loading 중 또는 하위 모달이 열려 있으면 무시
        if (
          isSubmitting ||
          uploadingThumbnail ||
          isLoadingEdit ||
          loadFailed ||
          anyModalOpen
        ) {
          return
        }
        // 단계형 5·7단계(저장 뒤 재위·재임·인간관계)에선 폼이 숨어 있다 — 다시 제출하면 같은 인물이 또 생긴다.
        if (wizardStep && wizardStep > PERSON_FORM_LAST_STEP) return
        e.preventDefault()
        // 1~3단계의 ⌘↵ = 다음 단계, 4단계(가족)에서 저장. ⇧⌘↵(등록 후 계속)은 어느 단계든 바로 저장
        if (
          wizardStep &&
          wizardStep < PERSON_FORM_LAST_STEP &&
          onWizardNext &&
          !e.shiftKey
        ) {
          onWizardNext()
          return
        }
        continueAfterSaveRef.current = Boolean(e.shiftKey && !isEditMode)
        f.requestSubmit()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [
    isSubmitting,
    uploadingThumbnail,
    isLoadingEdit,
    loadFailed,
    anyModalOpen,
    isEditMode,
    wizardStep,
    onWizardNext,
  ])

  useEffect(() => {
    if (!formHandleRef) return
    formHandleRef.current = {
      submit: (options?: { continueAfterSave?: boolean }) => {
        continueAfterSaveRef.current = Boolean(
          options?.continueAfterSave && !isEditMode,
        )
        formRef.current?.requestSubmit()
      },
      reset: () => {
        preserveCountryIdRef.current = null
        // 비운 폼인데 임시저장이 남으면 새로고침 때 지운 내용이 되살아난다
        discardDraftRef.current()
        setResetCounter((prev) => prev + 1)
        requestAnimationFrame(() => {
          document.getElementById(fid('surname'))?.focus()
        })
      },
      toggleAiAssist: () => {
        setAiPanelOpen((prev) => !prev)
      },
      registerAnother: () => registerAnotherRef.current(),
      getAiSuggestions: () => ({
        tenures: aiTenureSuggestionsRef.current,
        relationships: aiRelationshipSuggestionsRef.current,
      }),
      prepareHandoff: () => prepareHandoffRef.current(),
    }
    return () => {
      formHandleRef.current = null
    }
  }, [formHandleRef, isEditMode, fid])

  const handleUndoAiAssist = useCallback(() => {
    if (!aiUndoSnapshot) return
    dirtyTrackingEnabledRef.current = false
    formFieldsRef.current.forEach((field) =>
      field.restore((aiUndoSnapshot as Record<string, unknown>)[field.key]),
    )
    const snapCountryId = aiUndoSnapshot.countryId || ''
    const snapHistId = aiUndoSnapshot.historicalCountryId || ''
    const resolvedCountryLabel = snapHistId
      ? (historicalCountries.find((hc) => hc.id === snapHistId)?.name ?? '')
      : snapCountryId
        ? (modernCountries.find((mc) => mc.id === snapCountryId)?.name ?? '')
        : ''
    setCountryName(resolvedCountryLabel)
    setAiUndoSnapshot(null)
    aiTenureSuggestionsRef.current = []
    aiRelationshipSuggestionsRef.current = []
    setAiLastSummary(null)
    requestAnimationFrame(() => {
      dirtyTrackingEnabledRef.current = true
    })
    notify.info('AI 초안 적용 이전 상태로 되돌렸습니다.')
  }, [aiUndoSnapshot, historicalCountries, modernCountries])

  /**
   * 표기만 다른 기존 가문(아르파트 ↔ 아르파드 가문)이 있으면 새로 만들지 않고 그쪽에 연결할지 묻는다.
   * true = 처리 끝(연결했거나 취소), false = 비슷한 가문이 없음 — 생성을 이어 간다.
   */
  const linkSimilarDynastyInstead = useCallback(
    async (candidateName: string): Promise<boolean> => {
      const similar = findSimilarDynasty(candidateName, dynasties)
      if (!similar) return false
      const linkExisting = await confirm({
        title: '비슷한 가문이 이미 있습니다',
        message: `‘${similar.name}’ 가문이 이미 등록돼 있습니다. ‘${candidateName}’와(과) 같은 가문이면 새로 만들지 않고 기존 가문에 연결합니다. 다른 가문이라면 취소한 뒤 가문 관리에서 직접 등록해 주세요.`,
        confirmLabel: '기존 가문에 연결',
        cancelLabel: '취소',
      })
      if (linkExisting) {
        setDynastyId(similar.id)
        setAiUnmatchedHints((prev) => ({ ...prev, dynastyName: null }))
        markDirty()
        notify.success(`기존 ‘${similar.name}’ 가문에 연결했습니다.`)
      }
      return true
    },
    [dynasties, markDirty],
  )

  const handleQuickCreateUnmatchedDynasty = useCallback(
    async (targetDynastyName: string) => {
      if (quickCreatingKey) return
      if (await linkSimilarDynastyInstead(targetDynastyName)) return
      setQuickCreatingKey('dynasty')
      try {
        const draft = await assistDynastyForm({
          promptOrText: targetDynastyName,
        }).catch(() => null)
        // 가문 도우미가 이름을 다듬었으면(아르파드 가문 → 아르파드 왕조) 그 이름으로도 한 번 더 확인
        if (
          draft?.name &&
          draft.name !== targetDynastyName &&
          (await linkSimilarDynastyInstead(draft.name))
        ) {
          return
        }
        const created = (await dynastyApi.create({
          name: draft?.name || targetDynastyName,
          ...(draft?.description ? { description: draft.description } : {}),
          ...(draft?.originPlace ? { originPlace: draft.originPlace } : {}),
          ...(draft?.founderText ? { founderText: draft.founderText } : {}),
          ...(draft?.motto ? { motto: draft.motto } : {}),
          ...(draft?.startReason ? { startReason: draft.startReason } : {}),
          ...(draft?.endReason ? { endReason: draft.endReason } : {}),
          ...(draft?.start.year
            ? {
                startDateInfo: {
                  era: draft.start.era,
                  year: draft.start.year,
                  ...(draft.start.month ? { month: draft.start.month } : {}),
                  ...(draft.start.day ? { day: draft.start.day } : {}),
                },
              }
            : {}),
          ...(draft?.end.year
            ? {
                endDateInfo: {
                  era: draft.end.era,
                  year: draft.end.year,
                  ...(draft.end.month ? { month: draft.end.month } : {}),
                  ...(draft.end.day ? { day: draft.end.day } : {}),
                },
              }
            : {}),
        } as Parameters<
          typeof dynastyApi.create
        >[0])) as unknown as DynastyOptionSource
        if (created?.id) {
          setDynasties((prev) => [...prev, created])
          setDynastyId(created.id)
          setAiUnmatchedHints((prev) => ({ ...prev, dynastyName: null }))
          markDirty()
          notify.success(`‘${created.name}’ 가문을 생성하고 연결했습니다.`)
        }
      } catch (err) {
        notify.error(
          err instanceof Error ? err.message : '가문 빠른 생성에 실패했습니다.',
        )
      } finally {
        setQuickCreatingKey(null)
      }
    },
    [quickCreatingKey, markDirty, linkSimilarDynastyInstead],
  )

  const handleQuickCreateParent = useCallback(
    async (
      slot: 'father' | 'mother',
      targetParentName: string,
      /** 'AI가 찾은 부모'에서 미리 보여 준 초안 — 있으면 다시 부르지 않는다(null = 초안 없이 이름만) */
      presetDraft?: PersonFormAssistResponse | null,
    ) => {
      if (quickCreatingKey) return
      setQuickCreatingKey(slot)
      try {
        const aiDraft =
          presetDraft !== undefined
            ? presetDraft
            : await assistPersonForm({
                promptOrText: targetParentName,
                countryId: countryId || null,
                historicalCountryId: historicalCountryId || null,
              }).catch(() => null)

        const resolvedCountryId =
          aiDraft?.matchedCountryId || countryId || undefined
        const resolvedHistCountryId =
          aiDraft?.matchedHistoricalCountryId ||
          historicalCountryId ||
          undefined
        if (!resolvedCountryId && !resolvedHistCountryId) {
          notify.error(
            '먼저 현재 인물의 국적을 선택한 뒤 부모 빠른 생성을 실행해 주세요.',
          )
          return
        }

        const selfBirthNum = birthYear.trim() ? parseInt(birthYear, 10) : null
        const selfSigned =
          selfBirthNum && !Number.isNaN(selfBirthNum)
            ? (birthEra === 'BC' ? -1 : 1) * selfBirthNum
            : null
        const aiBirthSigned =
          aiDraft?.birth.year != null
            ? (aiDraft.birth.era === 'BC' ? -1 : 1) * aiDraft.birth.year
            : null
        const validParentBirth =
          aiDraft?.birth.year != null &&
          (selfSigned == null ||
            (aiBirthSigned != null && aiBirthSigned < selfSigned))

        const created = await createPerson({
          name: aiDraft?.name || targetParentName,
          ...(aiDraft?.surname ? { surname: aiDraft.surname } : {}),
          ...(aiDraft?.middleName ? { middleName: aiDraft.middleName } : {}),
          ...(aiDraft?.originalName
            ? { originalName: aiDraft.originalName }
            : {}),
          gender: slot === 'father' ? 'MALE' : 'FEMALE',
          ...(resolvedHistCountryId
            ? { historicalCountryId: resolvedHistCountryId }
            : resolvedCountryId
              ? { countryId: resolvedCountryId }
              : {}),
          ...(aiDraft?.matchedDynastyId || (slot === 'father' && dynastyId)
            ? {
                dynastyId:
                  aiDraft?.matchedDynastyId ||
                  (slot === 'father' ? dynastyId : undefined),
              }
            : {}),
          ...(aiDraft?.matchedReligionId
            ? { religionId: aiDraft.matchedReligionId }
            : {}),
          ...(validParentBirth && aiDraft?.birth.year
            ? {
                birth: {
                  era: aiDraft.birth.era,
                  year: aiDraft.birth.year,
                  ...(aiDraft.birth.month
                    ? { month: aiDraft.birth.month }
                    : {}),
                  ...(aiDraft.birth.day ? { day: aiDraft.birth.day } : {}),
                },
              }
            : { isBirthDateUnknown: true }),
          ...(!aiDraft?.isAlive && aiDraft?.death.year
            ? {
                death: {
                  era: aiDraft.death.era,
                  year: aiDraft.death.year,
                  ...(aiDraft.death.month
                    ? { month: aiDraft.death.month }
                    : {}),
                  ...(aiDraft.death.day ? { day: aiDraft.death.day } : {}),
                },
              }
            : { isDeathDateUnknown: true }),
        } as Parameters<typeof createPerson>[0])

        void queryClient.invalidateQueries({ queryKey: ['persons'] })
        setPersons((prev) =>
          prev.some((p) => p.id === created.id) ? prev : [...prev, created],
        )
        if (slot === 'father') {
          setFatherId(created.id)
          setAiUnmatchedHints((prev) => ({ ...prev, fatherName: null }))
        } else {
          setMotherId(created.id)
          setAiUnmatchedHints((prev) => ({ ...prev, motherName: null }))
        }
        setFamilyOpen(true)
        markDirty()
        notify.success(
          `${slot === 'father' ? '부친' : '모친'} ‘${getPersonDisplayName(created)}’ 인물을 생성하고 연결했습니다.`,
        )
      } catch (err) {
        notify.error(
          err instanceof Error
            ? err.message
            : '가족 인물 빠른 생성에 실패했습니다.',
        )
      } finally {
        setQuickCreatingKey(null)
      }
    },
    [
      quickCreatingKey,
      countryId,
      historicalCountryId,
      dynastyId,
      birthYear,
      birthEra,
      queryClient,
      markDirty,
    ],
  )

  /** AI가 찾았지만 DB에 없는 부모 — 4단계 가족 관계 칸 위 'AI가 찾은 부모' */
  const aiFoundParents = useMemo<AiFoundParentItem[]>(
    () =>
      [
        !fatherId && aiUnmatchedHints.fatherName
          ? { slot: 'father' as const, name: aiUnmatchedHints.fatherName }
          : null,
        !motherId && aiUnmatchedHints.motherName
          ? { slot: 'mother' as const, name: aiUnmatchedHints.motherName }
          : null,
      ].filter((item): item is AiFoundParentItem => item !== null),
    [fatherId, motherId, aiUnmatchedHints],
  )
  const aiFoundDynastyName = !dynastyId ? aiUnmatchedHints.dynastyName : null

  /** 부모 초안 — 누구의 부모인지 함께 적어 동명이인을 줄인다 */
  const loadAiParentDraft = useCallback(
    (item: AiFoundParentItem) => {
      const childName = namePreview.trim() || name.trim()
      return assistPersonForm({
        promptOrText: childName
          ? `${item.name} — ${childName}의 ${item.slot === 'father' ? '아버지' : '어머니'}`
          : item.name,
        countryId: countryId || null,
        historicalCountryId: historicalCountryId || null,
      }).catch(() => null)
    },
    [namePreview, name, countryId, historicalCountryId],
  )

  /** 요약 줄에서 '미등록 가문·부모'를 누르면 — 단계형이면 가문은 3단계(소속)·부모는 4단계(가족)로 넘긴 뒤 그 블록으로 */
  const jumpToAiFound = useCallback(
    (targetId: string) => {
      const targetStep: PersonRegisterWizardStep =
        targetId === 'ai-found-dynasty' ? 3 : 4
      if (wizardStep && wizardStep !== targetStep)
        onRequestWizardStep?.(targetStep)
      window.setTimeout(() => {
        const target = document.getElementById(targetId)
        target?.scrollIntoView({ block: 'center', behavior: 'smooth' })
        target?.focus({ preventScroll: true })
      }, 180)
    },
    [wizardStep, onRequestWizardStep],
  )

  const runPersonAiAssist = useCallback(
    async (
      promptOrText: string,
      preferredModel?: string,
      options?: {
        keepExisting?: boolean
        /** 이미 받은 초안 — 있으면 AI를 다시 부르지 않고 이걸 채운다 */
        presetResponse?: PersonFormAssistResponse
      },
    ) => {
      const trimmedPrompt = promptOrText.trim()
      if (!trimmedPrompt || aiLoading) return
      setAiLoading(true)
      setAiErrorMessage(null)
      try {
        const res =
          options?.presetResponse ??
          (await assistPersonForm({
            promptOrText: trimmedPrompt,
            currentName: name.trim() || undefined,
            currentSurname: surname.trim() || undefined,
            countryId: countryId || null,
            historicalCountryId: historicalCountryId || null,
            excludePersonId: editPersonId ?? null,
            preferredModel,
          }))

        aiTenureSuggestionsRef.current = res.tenures ?? []
        aiRelationshipSuggestionsRef.current = res.relationships ?? []
        setAiDiagnostics(res.diagnostics ?? [])
        setAiUnmatchedHints({
          dynastyName:
            !res.matchedDynastyId && res.suggestedDynastyName
              ? res.suggestedDynastyName
              : null,
          fatherName:
            !res.father && res.suggestedFatherName
              ? res.suggestedFatherName
              : null,
          motherName:
            !res.mother && res.suggestedMotherName
              ? res.suggestedMotherName
              : null,
        })
        if (res.errorDetail) {
          setAiErrorMessage(res.fallbackNotice || res.errorDetail)
          setAiPanelOpen(true)
        }

        setAiUndoSnapshot(buildDraftSnapshot())
        const shouldOverwrite = options?.keepExisting ? false : aiOverwrite
        let filledCount = 0

        const normCompact = (val: string) =>
          val.replace(/\s+/g, '').replace(/[·\-]/g, '').toLowerCase()
        const currentNameNorm = normCompact(name)
        const promptNorm = normCompact(trimmedPrompt)
        const combinedKorNorm = normCompact(
          `${res.surname ?? ''}${res.name ?? ''}`,
        )
        const combinedWestNorm = normCompact(
          [res.name, res.middleName, res.surname].filter(Boolean).join(''),
        )
        const matchesNickSeed = res.nicknames.some(
          (nick) => normCompact(nick.nickname) === currentNameNorm,
        )
        const typedCombinedIntoNameOnly =
          !surname.trim() &&
          Boolean(currentNameNorm) &&
          ((Boolean(res.surname && res.name) &&
            (currentNameNorm === combinedKorNorm ||
              currentNameNorm === combinedWestNorm)) ||
            (Boolean(res.name) &&
              (matchesNickSeed ||
                (currentNameNorm === promptNorm &&
                  normCompact(res.name) !== currentNameNorm))))

        if (
          res.surname &&
          (shouldOverwrite ||
            (!surname.trim() &&
              (!name.trim() ||
                typedCombinedIntoNameOnly ||
                normCompact(res.name) === currentNameNorm)))
        ) {
          setSurname(res.surname)
          filledCount += 1
        }
        if (
          res.name &&
          (shouldOverwrite || !name.trim() || typedCombinedIntoNameOnly)
        ) {
          setName(res.name)
          clearFieldError('name')
          filledCount += 1
        }
        if (res.middleName && (shouldOverwrite || !middleName.trim())) {
          setMiddleName(res.middleName)
          filledCount += 1
        }
        if (
          res.nameDisplayOrder &&
          (shouldOverwrite ||
            nameFormat === 'auto' ||
            typedCombinedIntoNameOnly)
        ) {
          setNameFormat(res.nameDisplayOrder)
        }

        if (
          (res.matchedHistoricalCountryId || res.matchedCountryId) &&
          (shouldOverwrite || !primaryCountryId)
        ) {
          if (res.matchedHistoricalCountryId) {
            setHistoricalCountryId(res.matchedHistoricalCountryId)
            setCountryId('')
            setCountryName(
              res.matchedCountryName ??
                historicalCountries.find(
                  (hc) => hc.id === res.matchedHistoricalCountryId,
                )?.name ??
                '',
            )
          } else if (res.matchedCountryId) {
            setCountryId(res.matchedCountryId)
            setHistoricalCountryId('')
            setCountryName(
              res.matchedCountryName ??
                modernCountries.find((mc) => mc.id === res.matchedCountryId)
                  ?.name ??
                '',
            )
          }
          clearFieldError('countryId')
          filledCount += 1
        }

        if (res.gender && (shouldOverwrite || !gender)) {
          setGender(res.gender)
          clearFieldError('gender')
          filledCount += 1
        }

        if (res.originalName && (shouldOverwrite || !originalName.trim())) {
          setOriginalName(res.originalName)
          setNameMeaningsOpen(true)
          filledCount += 1
        }
        if (res.surnameMeaning && (shouldOverwrite || !surnameMeaning.trim())) {
          setSurnameMeaning(res.surnameMeaning)
          setNameMeaningsOpen(true)
          filledCount += 1
        }
        if (res.nameMeaning && (shouldOverwrite || !nameMeaning.trim())) {
          setNameMeaning(res.nameMeaning)
          setNameMeaningsOpen(true)
          filledCount += 1
        }
        if (
          res.middleNameMeaning &&
          (shouldOverwrite || !middleNameMeaning.trim())
        ) {
          setMiddleNameMeaning(res.middleNameMeaning)
          setNameMeaningsOpen(true)
          filledCount += 1
        }

        if (res.nicknames.length > 0) {
          const incomingNicks: NicknameRow[] = res.nicknames.map((nick) => ({
            nickname: nick.nickname,
            type: normalizeNicknameType(nick.type),
            reason: nick.reason ?? '',
          }))
          if (shouldOverwrite || nicknameRows.length === 0) {
            setNicknameRows(incomingNicks)
            setNameMeaningsOpen(true)
            filledCount += 1
          } else {
            const existingSet = new Set(
              nicknameRows.map((r) => normCompact(r.nickname)),
            )
            const freshNicks = incomingNicks.filter(
              (r) => !existingSet.has(normCompact(r.nickname)),
            )
            if (freshNicks.length > 0) {
              setNicknameRows([...nicknameRows, ...freshNicks])
              setNameMeaningsOpen(true)
              filledCount += 1
            }
          }
        }

        // 생몰 · 활동시기
        const birthEmpty = !birthYear.trim() && !isBirthDateUnknown
        if (
          (res.birth.year != null || res.birth.isUnknown) &&
          (shouldOverwrite || birthEmpty)
        ) {
          if (res.birth.year != null) {
            setBirthEra(res.birth.era)
            setBirthYear(String(res.birth.year))
            setBirthMonth(
              res.birth.month != null ? String(res.birth.month) : '',
            )
            setBirthDay(res.birth.day != null ? String(res.birth.day) : '')
            setIsBirthDateUnknown(false)
            setIsBirthDateApproximate(Boolean(res.birth.isApproximate))
          } else {
            setBirthYear('')
            setBirthMonth('')
            setBirthDay('')
            setIsBirthDateUnknown(true)
            setIsBirthDateApproximate(false)
          }
          setErrors((prev) => {
            if (!prev.birth) return prev
            const next = { ...prev }
            delete next.birth
            return next
          })
          filledCount += 1
        }

        const deathEmpty = !deathYear.trim() && !isAlive && !isDeathDateUnknown
        if (
          (res.isAlive || res.death.year != null || res.death.isUnknown) &&
          (shouldOverwrite || deathEmpty)
        ) {
          if (res.isAlive) {
            setIsAlive(true)
            setIsDeathDateUnknown(false)
            setIsDeathDateApproximate(false)
            setDeathYear('')
            setDeathMonth('')
            setDeathDay('')
          } else if (res.death.year != null) {
            setIsAlive(false)
            setIsDeathDateUnknown(false)
            setIsDeathDateApproximate(Boolean(res.death.isApproximate))
            setDeathEra(res.death.era)
            setDeathYear(String(res.death.year))
            setDeathMonth(
              res.death.month != null ? String(res.death.month) : '',
            )
            setDeathDay(res.death.day != null ? String(res.death.day) : '')
          } else {
            setIsAlive(false)
            setIsDeathDateUnknown(true)
            setIsDeathDateApproximate(false)
            setDeathYear('')
            setDeathMonth('')
            setDeathDay('')
          }
          setErrors((prev) => {
            if (!prev.death) return prev
            const next = { ...prev }
            delete next.death
            return next
          })
          filledCount += 1
        }

        if (
          (res.floruitStartYear != null || res.floruitEndYear != null) &&
          (shouldOverwrite ||
            (!floruitStartYear.trim() &&
              !floruitEndYear.trim() &&
              !birthYear.trim() &&
              !res.birth.year))
        ) {
          setFloruitEra(res.floruitEra ?? 'AD')
          setFloruitStartYear(
            res.floruitStartYear != null ? String(res.floruitStartYear) : '',
          )
          setFloruitEndYear(
            res.floruitEndYear != null ? String(res.floruitEndYear) : '',
          )
          filledCount += 1
        }

        if (res.birthNote && (shouldOverwrite || !birthNote.trim())) {
          setBirthNote(res.birthNote)
          setLifeDetailsOpen(true)
          filledCount += 1
        }
        // 약력 — 서식(HTML) 약력은 이 폼에서 고치지 않으므로 덮어쓰지 않는다
        if (
          res.biography?.trim() &&
          !biographyHasMarkup(loadedBiographyRef.current) &&
          (shouldOverwrite || !biography.trim())
        ) {
          setBiography(res.biography.trim())
          filledCount += 1
        }
        if (!res.isAlive) {
          if (res.deathType && (shouldOverwrite || !deathType)) {
            setDeathType(res.deathType)
            setLifeDetailsOpen(true)
            filledCount += 1
          }
          if (res.deathCause && (shouldOverwrite || !deathCause.trim())) {
            setDeathCause(res.deathCause)
            setLifeDetailsOpen(true)
            filledCount += 1
          }
          if (res.deathNote && (shouldOverwrite || !deathNote.trim())) {
            setDeathNote(res.deathNote)
            setLifeDetailsOpen(true)
            filledCount += 1
          }
        }

        // 장소 (출생지 · 사망지 · 묘소/안장지)
        const toPlaceResult = (
          pl: PersonFormAssistPlace | null,
        ): PlaceResult | null => {
          if (!pl) return null
          const label = pl.modernName || pl.historicalLabel
          if (!label) return null
          return {
            placeId: pl.matchedPlaceId ?? undefined,
            cityId: pl.matchedCityId ?? undefined,
            adminDivisionId: pl.matchedAdminDivisionId ?? undefined,
            shortName: label,
            displayName:
              pl.modernAddress && pl.modernAddress !== label
                ? `${label} (${pl.modernAddress})`
                : label,
            latitude: pl.latitude ?? null,
            longitude: pl.longitude ?? null,
            modernAddress: pl.modernAddress ?? null,
            isManual: !pl.matchedPlaceId && pl.latitude == null,
          }
        }

        if (res.birthPlace) {
          const nextBp = toPlaceResult(res.birthPlace)
          if (nextBp && (shouldOverwrite || !birthPlace)) {
            setBirthPlace(nextBp)
            setBirthCityId(nextBp.cityId ?? '')
            setLifeDetailsOpen(true)
            filledCount += 1
          }
          if (
            res.birthPlace.historicalLabel &&
            (shouldOverwrite || !birthHistoricalLabel.trim())
          ) {
            setBirthHistoricalLabel(res.birthPlace.historicalLabel)
            setLifeDetailsOpen(true)
          }
        }

        if (!res.isAlive && res.deathPlace) {
          const nextDp = toPlaceResult(res.deathPlace)
          if (nextDp && (shouldOverwrite || !deathPlace)) {
            setDeathPlace(nextDp)
            setDeathCityId(nextDp.cityId ?? '')
            setLifeDetailsOpen(true)
            filledCount += 1
          }
          if (
            res.deathPlace.historicalLabel &&
            (shouldOverwrite || !deathHistoricalLabel.trim())
          ) {
            setDeathHistoricalLabel(res.deathPlace.historicalLabel)
            setLifeDetailsOpen(true)
          }
        }

        if (!res.isAlive && res.burialPlace) {
          const nextBrp = toPlaceResult(res.burialPlace)
          if (nextBrp && (shouldOverwrite || !burialPlace)) {
            setBurialPlace(nextBrp)
            setLifeDetailsOpen(true)
            filledCount += 1
          }
          if (
            res.burialPlace.historicalLabel &&
            (shouldOverwrite || !burialHistoricalLabel.trim())
          ) {
            setBurialHistoricalLabel(res.burialPlace.historicalLabel)
            setLifeDetailsOpen(true)
          }
        }
        if (
          !res.isAlive &&
          res.burialNote &&
          (shouldOverwrite || !burialNote.trim())
        ) {
          setBurialNote(res.burialNote)
          setLifeDetailsOpen(true)
          filledCount += 1
        }

        // 가문 · 종교 · 추가 국가 소속
        if (res.matchedDynastyId && (shouldOverwrite || !dynastyId)) {
          setDynastyId(res.matchedDynastyId)
          filledCount += 1
        }
        if (res.matchedReligionId && (shouldOverwrite || !religionId)) {
          setReligionId(res.matchedReligionId)
          filledCount += 1
        }

        if (res.countryAffiliations.length > 0) {
          const incomingAffs = res.countryAffiliations
            .filter(
              (aff) => aff.matchedCountryId || aff.matchedHistoricalCountryId,
            )
            .map((aff) =>
              makeAffiliationRow({
                affiliationType: aff.affiliationType,
                countryId: aff.matchedCountryId ?? undefined,
                historicalCountryId:
                  aff.matchedHistoricalCountryId ?? undefined,
                countryLabel: aff.countryName,
                startDate: aff.startDate ?? undefined,
                endDate: aff.endDate ?? undefined,
                note: aff.note ?? undefined,
              }),
            )
          if (incomingAffs.length > 0) {
            if (shouldOverwrite || countryAffiliations.length === 0) {
              setCountryAffiliations(incomingAffs)
              setExtraAffiliationsOpen(true)
              filledCount += 1
            } else {
              const existingAffKeys = new Set(
                countryAffiliations.map(
                  (r) =>
                    `${r.historicalCountryId || r.countryId}:${r.affiliationType}`,
                ),
              )
              const freshAffs = incomingAffs.filter(
                (r) =>
                  !existingAffKeys.has(
                    `${r.historicalCountryId || r.countryId}:${r.affiliationType}`,
                  ),
              )
              if (freshAffs.length > 0) {
                setCountryAffiliations([...countryAffiliations, ...freshAffs])
                setExtraAffiliationsOpen(true)
                filledCount += 1
              }
            }
          }
        }

        // 가족 인물 DB 정본 주입 및 매칭 반영
        const matchedFamilyMembers: PersonFormAssistFamilyMember[] = [
          res.father,
          res.mother,
          res.adoptiveFather,
          res.adoptiveMother,
          ...res.spouses.map((sp) => sp.person),
        ].filter((m): m is PersonFormAssistFamilyMember => Boolean(m))

        if (matchedFamilyMembers.length > 0) {
          loadPersons()
          setPersons((prev) => {
            const seen = new Set(prev.map((p) => p.id))
            const stubs: PersonResponseDto[] = []
            for (const fm of matchedFamilyMembers) {
              if (seen.has(fm.personId)) continue
              seen.add(fm.personId)
              stubs.push({
                id: fm.personId,
                name: fm.name,
                surname: fm.surname,
                gender: fm.gender,
                birthEra: fm.birthEra,
                birthYear: fm.birthYear,
                deathEra: fm.deathEra,
                deathYear: fm.deathYear,
                dynastyId: fm.dynastyId,
                countryId: fm.countryId,
                historicalCountryId: fm.historicalCountryId,
              } as unknown as PersonResponseDto)
            }
            return stubs.length > 0 ? [...prev, ...stubs] : prev
          })
        }

        let familyMatchedCount = 0
        if (res.father && (shouldOverwrite || !fatherId)) {
          setFatherId(res.father.personId)
          setFamilyOpen(true)
          filledCount += 1
          familyMatchedCount += 1
        }
        if (res.mother && (shouldOverwrite || !motherId)) {
          setMotherId(res.mother.personId)
          setFamilyOpen(true)
          filledCount += 1
          familyMatchedCount += 1
        }
        if (res.adoptiveFather && (shouldOverwrite || !adoptiveFatherId)) {
          setAdoptiveFatherId(res.adoptiveFather.personId)
          setFamilyOpen(true)
          filledCount += 1
          familyMatchedCount += 1
        }
        if (res.adoptiveMother && (shouldOverwrite || !adoptiveMotherId)) {
          setAdoptiveMotherId(res.adoptiveMother.personId)
          setFamilyOpen(true)
          filledCount += 1
          familyMatchedCount += 1
        }
        if (res.illegitimate && (shouldOverwrite || !illegitimate)) {
          setIllegitimate(true)
          setFamilyOpen(true)
          filledCount += 1
        }
        if (res.birthOrder != null && (shouldOverwrite || !birthOrder.trim())) {
          setBirthOrder(String(res.birthOrder))
          setFamilyOpen(true)
          filledCount += 1
        }
        if (
          res.genderBirthOrder != null &&
          (shouldOverwrite || !genderBirthOrder.trim())
        ) {
          setGenderBirthOrder(String(res.genderBirthOrder))
          setFamilyOpen(true)
          filledCount += 1
        }
        if (res.spouses.length > 0) {
          const incomingSpouses: SpouseFormRow[] = res.spouses.map((sp) => ({
            spouseId: sp.person.personId,
            start: sp.marriageStart
              ? {
                  era: sp.marriageStart.era,
                  year: String(sp.marriageStart.year),
                  month:
                    sp.marriageStart.month != null
                      ? String(sp.marriageStart.month)
                      : '',
                  day:
                    sp.marriageStart.day != null
                      ? String(sp.marriageStart.day)
                      : '',
                }
              : emptyPartialDateParts(),
            end: sp.marriageEnd
              ? {
                  era: sp.marriageEnd.era,
                  year: String(sp.marriageEnd.year),
                  month:
                    sp.marriageEnd.month != null
                      ? String(sp.marriageEnd.month)
                      : '',
                  day:
                    sp.marriageEnd.day != null
                      ? String(sp.marriageEnd.day)
                      : '',
                }
              : emptyPartialDateParts(),
            rank: sp.marriageRank ?? '',
            endReason: sp.marriageEndReason ?? '',
            rankHolderId: null,
            note: sp.note ?? null,
          }))
          if (shouldOverwrite || spouseRows.length === 0) {
            setSpouseRows(incomingSpouses)
            setFamilyOpen(true)
            filledCount += 1
            familyMatchedCount += incomingSpouses.length
          } else {
            const seenSp = new Set(spouseRows.map((r) => r.spouseId))
            const freshSp = incomingSpouses.filter(
              (r) => !seenSp.has(r.spouseId),
            )
            if (freshSp.length > 0) {
              setSpouseRows([...spouseRows, ...freshSp])
              setFamilyOpen(true)
              filledCount += 1
              familyMatchedCount += freshSp.length
            }
          }
        }

        dirtyTrackingEnabledRef.current = true
        setIsDirty(true)

        const summaryParts = [`${filledCount}개 항목 채움`]
        if (res.nicknames.length > 0) {
          summaryParts.push(`별칭 ${res.nicknames.length}건`)
        }
        if (familyMatchedCount > 0) {
          summaryParts.push(`가족 ${familyMatchedCount}명 연결`)
        }
        const summaryNote = summaryParts.join(' · ')
        if (res.errorDetail) {
          setAiLastSummary(filledCount > 0 ? summaryNote : null)
          notify.error(res.fallbackNotice || res.errorDetail)
        } else if (filledCount === 0) {
          const emptyReason = !shouldOverwrite
            ? '새로 채운 빈 칸이 없습니다. 이미 입력된 칸을 갱신하려면 ‘이미 입력된 칸도 덮어쓰기’를 켜고 다시 실행해 주세요.'
            : (res.fallbackNotice ??
              'AI 응답에서 적용 가능한 인물 정보를 찾지 못했습니다. 인물 설명을 덧붙이거나 모델을 변경해 다시 시도해 주세요.')
          setAiErrorMessage(emptyReason)
          setAiPanelOpen(true)
          setAiLastSummary(null)
          notify.info(emptyReason)
        } else if (res.fallbackNotice) {
          setAiLastSummary(summaryNote)
          setAiPanelOpen(false)
          notify.info(`${res.fallbackNotice} (${summaryNote})`)
        } else {
          // 채웠으면 패널(입력칸·예시·실행 줄)을 접고 맨 위 한 줄만 남긴다 — '다시 쓰기'로 다시 연다
          setAiLastSummary(summaryNote)
          setAiPanelOpen(false)
          notify.success(`AI 인물 초안 반영 완료 (${summaryNote})`)
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'AI 인물 초안 생성에 실패했습니다.'
        setAiErrorMessage(msg)
        setAiDiagnostics([
          `클라이언트 요청 실패 (${new Date().toLocaleTimeString('ko-KR')})`,
          msg,
        ])
        setAiPanelOpen(true)
        notify.error(msg)
      } finally {
        setAiLoading(false)
      }
    },
    [
      aiLoading,
      aiOverwrite,
      name,
      surname,
      middleName,
      nameFormat,
      countryId,
      historicalCountryId,
      primaryCountryId,
      editPersonId,
      gender,
      originalName,
      surnameMeaning,
      nameMeaning,
      middleNameMeaning,
      nicknameRows,
      birthYear,
      isBirthDateUnknown,
      deathYear,
      isAlive,
      isDeathDateUnknown,
      floruitStartYear,
      floruitEndYear,
      birthNote,
      biography,
      deathType,
      deathCause,
      deathNote,
      birthPlace,
      deathPlace,
      burialPlace,
      birthHistoricalLabel,
      deathHistoricalLabel,
      burialHistoricalLabel,
      burialNote,
      dynastyId,
      religionId,
      countryAffiliations,
      fatherId,
      motherId,
      adoptiveFatherId,
      adoptiveMotherId,
      illegitimate,
      birthOrder,
      genderBirthOrder,
      spouseRows,
      historicalCountries,
      modernCountries,
      buildDraftSnapshot,
      clearFieldError,
      loadPersons,
    ],
  )

  // 넘겨받은 AI 초안은 한 번만 채운다 — 신규 등록에서만
  const initialAiDraftAppliedRef = useRef(false)
  useEffect(() => {
    if (!initialAiDraft || isEditMode || initialAiDraftAppliedRef.current)
      return
    initialAiDraftAppliedRef.current = true
    void runPersonAiAssist(initialAiDraft.prompt, undefined, {
      presetResponse: initialAiDraft.response,
    })
  }, [initialAiDraft, isEditMode, runPersonAiAssist])

  const handleRemoveThumbnail = () => {
    if (pendingThumbnailFile) {
      setThumbnailObjectUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev)
        return null
      })
      setPendingThumbnailFile(null)
      setThumbnailMarkedForRemoval(false)
      return
    }
    if (profileImageUrl.trim()) {
      setProfileImageUrl('')
      if (isEditMode) setThumbnailMarkedForRemoval(true)
    }
  }

  // ─── 검증 ──────────────────────────────────────────────────────────────────
  const isValidYear = (y: string): boolean => {
    if (!y.trim()) return true
    const n = Number(y)
    return Number.isInteger(n) && n >= 1 && n <= 9999
  }

  /**
   * 출생/사망 검증 — 범위, 미래 차단, 사망>=출생 비교를 한 곳에 모음.
   * validate() submit 경로와 인라인(date select 직후) 경로가 공유.
   * 인자로 값을 받기 때문에 state setter 직후의 stale state 문제 없음.
   */
  const computeBirthDeathErrors = (
    birth: {
      era: Era
      year: string
      month: string
      day: string
      unknown: boolean
    },
    death: {
      era: Era
      year: string
      month: string
      day: string
      unknown: boolean
      alive: boolean
    },
  ): { birth?: string; death?: string } => {
    const errs: { birth?: string; death?: string } = {}
    const today = new Date()
    const todayVal =
      today.getFullYear() * 10000 +
      (today.getMonth() + 1) * 100 +
      today.getDate()

    // 출생 — 범위 + 미래 차단
    if (!birth.unknown && birth.year.trim()) {
      if (!isValidYear(birth.year)) {
        errs.birth = '출생 연도는 1~9999 범위의 정수여야 합니다.'
      } else if (birth.era === 'AD') {
        const by = parseInt(birth.year, 10)
        const bm = birth.month ? parseInt(birth.month, 10) : 1
        const bd = birth.day ? parseInt(birth.day, 10) : 1
        if (by * 10000 + bm * 100 + bd > todayVal) {
          errs.birth = '출생일은 오늘 이후일 수 없습니다.'
        }
      }
    }

    // 사망 — 범위 + 미래 차단 + 출생일과 비교
    if (!death.alive && !death.unknown && death.year.trim()) {
      if (!isValidYear(death.year)) {
        errs.death = '사망 연도는 1~9999 범위의 정수여야 합니다.'
      } else if (death.era === 'AD') {
        const dy = parseInt(death.year, 10)
        const dm = death.month ? parseInt(death.month, 10) : 1
        const dd = death.day ? parseInt(death.day, 10) : 1
        if (dy * 10000 + dm * 100 + dd > todayVal) {
          errs.death = '사망일은 오늘 이후일 수 없습니다.'
        }
      }
      // 비교 검증 — 둘 다 정상값일 때만
      if (
        !errs.birth &&
        !errs.death &&
        !birth.unknown &&
        birth.year.trim() &&
        isValidYear(birth.year)
      ) {
        const by = parseInt(birth.year, 10)
        const bm = birth.month ? parseInt(birth.month, 10) : 1
        const bd = birth.day ? parseInt(birth.day, 10) : 1
        const dy = parseInt(death.year, 10)
        const dm = death.month ? parseInt(death.month, 10) : 1
        const dd = death.day ? parseInt(death.day, 10) : 1
        // 부호는 연도에만 적용(iso-date.ts dateSortKey와 동일: 부호연도×10000 + 월×100 + 일).
        // 합성 키 전체에 -1을 곱하면 같은 BC 연도 안에서 월·일 순서가 뒤집힌다.
        const birthVal = (birth.era === 'BC' ? -by : by) * 10000 + bm * 100 + bd
        const deathVal = (death.era === 'BC' ? -dy : dy) * 10000 + dm * 100 + dd
        if (deathVal < birthVal) {
          errs.death = '사망일은 출생일 이후여야 합니다.'
        }
      }
    }
    return errs
  }

  /** 단일 키 인라인 갱신 — true면 셋, false면 클리어. */
  const setOrClearError = (key: string, msg: string | undefined) => {
    setErrors((prev) => {
      const next = { ...prev }
      if (msg) next[key] = msg
      else delete next[key]
      return next
    })
  }

  /** 필수 텍스트 필드 onBlur — 빈 값이면 에러 노출. 성에만 값이 있으면 단일명 안내 문구로 분기. */
  const handleRequiredTextBlur = (key: 'name', value: string) => {
    const errMsg = resolveNameRequiredError(value, surname)
    if (errMsg) {
      setOrClearError(key, errMsg)
    }
  }

  /** 성 칸에만 단일명을 적고 이름 칸을 비웠을 때 한 번의 클릭으로 이름 칸으로 이동 */
  const handleMoveSurnameToName = () => {
    const movedName = surname.trim()
    if (!movedName) return
    setName(movedName)
    setSurname('')
    if (surnameMeaning.trim() && !nameMeaning.trim()) {
      setNameMeaning(surnameMeaning)
      setSurnameMeaning('')
    }
    clearFieldError('name')
    markDirty()
    requestAnimationFrame(() => {
      document.getElementById(fid('name'))?.focus()
    })
  }

  const validate = (): Record<string, string> => {
    const e: Record<string, string> = {}
    // 성(surname)은 외자·단일명·성 미상 인물을 위해 선택. 이름·성별·국적만 필수.
    const nameErr = resolveNameRequiredError(name, surname)
    if (nameErr) e.name = nameErr
    if (!gender) e.gender = REQUIRED_MESSAGES.gender
    if (!primaryCountryId) e.countryId = REQUIRED_MESSAGES.countryId
    const dateErrs = computeBirthDeathErrors(
      {
        era: birthEra,
        year: birthYear,
        month: birthMonth,
        day: birthDay,
        unknown: isBirthDateUnknown,
      },
      {
        era: deathEra,
        year: deathYear,
        month: deathMonth,
        day: deathDay,
        unknown: isDeathDateUnknown,
        alive: isAlive,
      },
    )
    if (dateErrs.birth) e.birth = dateErrs.birth
    if (dateErrs.death) e.death = dateErrs.death
    // 국가 소속 행의 기간 역전(종료<시작)은 서버로 잘못 전송되므로 제출 차단.
    // 소속 행이 상시 노출이라 파생 aria-invalid로 handleSubmit 첫-오류 스크롤이 곧바로 착지한다.
    if (hasAffiliationDateError(countryAffiliations)) {
      setExtraAffiliationsOpen(true)
      e._form =
        '국가 소속의 기간을 확인해주세요. 종료일이 시작일보다 빠른 행이 있습니다.'
    }
    // 배우자 미선택 행에 혼인일·서열·메모만 입력하면 저장 시 조용히 폐기되므로 제출 차단.
    const normalizedSpouseRows = spouseRows.map((row) =>
      normalizeSpouseRow(row),
    )
    const orphanSpouseMeta = normalizedSpouseRows.some(
      (row) =>
        !row.spouseId &&
        (hasAnyPartialDateInput(row.start) ||
          hasAnyPartialDateInput(row.end) ||
          row.rank ||
          row.endReason ||
          (row.note && row.note.trim())),
    )
    // 혼인 종료일이 시작일보다 빠른 행(음수 기간)도 차단 — 공통 정밀도까지만 보수 비교(BC 안전).
    const badSpouseDate = normalizedSpouseRows.some(
      (row) => row.spouseId && isPartialRangeInverted(row.start, row.end),
    )
    // 같은 배우자를 여러 행에 입력하면 buildSpouseRelations의 dedup(=@@unique([personId,spouseId])
    // 미러)이 둘째 이후 행(다른 혼인일·서열·메모)을 조용히 폐기하므로 제출 전 차단·안내한다.
    const spouseIdsSeen = new Set<string>()
    const duplicateSpouse = normalizedSpouseRows.some((row) => {
      if (!row.spouseId) return false
      if (spouseIdsSeen.has(row.spouseId)) return true
      spouseIdsSeen.add(row.spouseId)
      return false
    })

    // 가족 관계 도메인 선행 검증 — 썸네일 업로드(uploadFile) 전에 차단하여 고아 파일 생성을 막는다.
    const familyDomainErrors: string[] = []
    const parentSlots = [
      fatherId,
      motherId,
      adoptiveFatherId,
      adoptiveMotherId,
    ].filter(Boolean)
    if (editPersonId && parentSlots.includes(editPersonId)) {
      familyDomainErrors.push(
        '자기 자신을 부모(양부모 포함)로 지정할 수 없습니다.',
      )
    }
    if (new Set(parentSlots).size !== parentSlots.length) {
      familyDomainErrors.push(
        '같은 인물을 두 개 이상의 부모(생부모·양부모) 슬롯에 중복 지정할 수 없습니다.',
      )
    }
    const fatherGender = (personById.get(fatherId)?.gender ?? '').toUpperCase()
    const adoptFatherGender = (
      personById.get(adoptiveFatherId)?.gender ?? ''
    ).toUpperCase()
    const motherGender = (personById.get(motherId)?.gender ?? '').toUpperCase()
    const adoptMotherGender = (
      personById.get(adoptiveMotherId)?.gender ?? ''
    ).toUpperCase()
    if (fatherGender === 'FEMALE' || adoptFatherGender === 'FEMALE') {
      familyDomainErrors.push(
        '여성 인물을 아버지(또는 양부)로 지정할 수 없습니다.',
      )
    }
    if (motherGender === 'MALE' || adoptMotherGender === 'MALE') {
      familyDomainErrors.push(
        '남성 인물을 어머니(또는 양모)로 지정할 수 없습니다.',
      )
    }

    // 친부모(생부·생모) 및 직계 존속 출생연도·사망연도 역전 검증 (양부모는 연대 제약 제외)
    const selfBirthTrim = birthYear.trim()
    const selfBirthNum =
      !isBirthDateUnknown && selfBirthTrim ? Number(selfBirthTrim) : Number.NaN
    const selfBirthSigned =
      Number.isInteger(selfBirthNum) && selfBirthNum > 0
        ? birthEra === 'BC'
          ? -selfBirthNum
          : selfBirthNum
        : null
    const selfDeathTrim = deathYear.trim()
    const selfDeathNum =
      !isAlive && !isDeathDateUnknown && selfDeathTrim
        ? Number(selfDeathTrim)
        : Number.NaN
    const selfDeathSigned =
      Number.isInteger(selfDeathNum) && selfDeathNum > 0
        ? deathEra === 'BC'
          ? -selfDeathNum
          : selfDeathNum
        : null

    const signedBirthOf = (p?: PersonResponseDto): number | null => {
      if (!p) return null
      if (p.birthYear != null && !Number.isNaN(p.birthYear)) {
        const mag = Math.abs(p.birthYear)
        return p.birthEra === 'BC' ? -mag : mag
      }
      const legacyBirthDate = (
        p as PersonResponseDto & { birthDate?: string | null }
      ).birthDate
      if (legacyBirthDate) {
        const parsed = parseDateString(legacyBirthDate)
        if (parsed.year > 0) {
          return (p.birthEra ?? parsed.era) === 'BC'
            ? -parsed.year
            : parsed.year
        }
      }
      return null
    }
    const signedDeathOf = (p?: PersonResponseDto): number | null => {
      if (!p) return null
      if (p.deathYear != null && !Number.isNaN(p.deathYear)) {
        const mag = Math.abs(p.deathYear)
        return p.deathEra === 'BC' ? -mag : mag
      }
      const legacyDeathDate = (
        p as PersonResponseDto & { deathDate?: string | null }
      ).deathDate
      if (legacyDeathDate) {
        const parsed = parseDateString(legacyDeathDate)
        if (parsed.year > 0) {
          return (p.deathEra ?? parsed.era) === 'BC'
            ? -parsed.year
            : parsed.year
        }
      }
      return null
    }

    if (selfBirthSigned != null) {
      const visitedBioAnc = new Set<string>()
      let frontier = [fatherId, motherId].filter(
        (pid): pid is string => Boolean(pid) && pid !== editPersonId,
      )
      let depth = 0
      let birthOrderViolated = false
      while (frontier.length > 0 && depth < 16 && !birthOrderViolated) {
        const next: string[] = []
        for (const bioPid of frontier) {
          if (visitedBioAnc.has(bioPid)) continue
          visitedBioAnc.add(bioPid)
          const anc = personById.get(bioPid)
          const pBirthSigned = signedBirthOf(anc)
          if (pBirthSigned != null && pBirthSigned >= selfBirthSigned) {
            familyDomainErrors.push(
              depth === 0
                ? '친생 부모(생부·생모)의 출생연도는 자녀의 출생연도보다 앞선 해여야 합니다.'
                : '친생 조상(조부모 등 직계 존속)의 출생연도는 후손의 출생연도보다 앞선 해여야 합니다.',
            )
            birthOrderViolated = true
            break
          }
          if (anc?.fatherId && !visitedBioAnc.has(anc.fatherId)) {
            next.push(anc.fatherId)
          }
          if (anc?.motherId && !visitedBioAnc.has(anc.motherId)) {
            next.push(anc.motherId)
          }
        }
        frontier = next
        depth += 1
      }
      if (motherId) {
        const motherDeathSigned = signedDeathOf(personById.get(motherId))
        if (motherDeathSigned != null && motherDeathSigned < selfBirthSigned) {
          familyDomainErrors.push(
            '친모의 사망 연도는 친자녀의 출생 연도보다 이전일 수 없습니다.',
          )
        }
      }
      if (fatherId) {
        const fatherDeathSigned = signedDeathOf(personById.get(fatherId))
        if (
          fatherDeathSigned != null &&
          fatherDeathSigned + 1 < selfBirthSigned
        ) {
          familyDomainErrors.push(
            '친부의 사망 연도(+1년 유복자 범위) 이후에 출생한 인물을 친자녀로 지정할 수 없습니다.',
          )
        }
      }
    }

    // 혼인 시작·종료 연도 vs 부부 양측 출생·사망 연도 검증
    const signedPartialYear = (parts: {
      era?: 'AD' | 'BC'
      year?: string
    }): number | null => {
      const yTrim = (parts.year ?? '').trim()
      if (!yTrim) return null
      const num = Number(yTrim)
      if (!Number.isInteger(num) || num <= 0) return null
      return parts.era === 'BC' ? -num : num
    }
    let spouseBirthViolation = false
    let spouseDeathViolation = false
    for (const row of normalizedSpouseRows) {
      if (!row.spouseId) continue
      const mStart = signedPartialYear(row.start)
      const mEnd = signedPartialYear(row.end)
      if (mStart == null && mEnd == null) continue
      const sp = personById.get(row.spouseId)
      const spBirth = signedBirthOf(sp)
      const spDeath = signedDeathOf(sp)
      if (
        (selfBirthSigned != null &&
          ((mStart != null && mStart < selfBirthSigned) ||
            (mEnd != null && mEnd < selfBirthSigned))) ||
        (spBirth != null &&
          ((mStart != null && mStart < spBirth) ||
            (mEnd != null && mEnd < spBirth)))
      ) {
        spouseBirthViolation = true
      }
      if (
        (selfDeathSigned != null &&
          ((mStart != null && mStart > selfDeathSigned) ||
            (mEnd != null && mEnd > selfDeathSigned))) ||
        (spDeath != null &&
          ((mStart != null && mStart > spDeath) ||
            (mEnd != null && mEnd > spDeath)))
      ) {
        spouseDeathViolation = true
      }
    }
    if (spouseBirthViolation) {
      familyDomainErrors.push(
        '혼인 시작·종료 연도는 부부 당사자의 출생 연도보다 이전일 수 없습니다.',
      )
    }
    if (spouseDeathViolation) {
      familyDomainErrors.push(
        '혼인 시작·종료 연도는 부부 당사자의 사망 연도보다 이후일 수 없습니다.',
      )
    }

    // 배우자 vs 본인·부모(양부모 포함)·직계 존비속·형제자매 교차 충돌 및 역방향 자녀 정합성 검증
    const parentSet = new Set(parentSlots)
    const activeSpouseIds = [...spouseIdsSeen]
    if (editPersonId && activeSpouseIds.includes(editPersonId)) {
      familyDomainErrors.push('자기 자신을 배우자로 지정할 수 없습니다.')
    }
    if (activeSpouseIds.some((sid) => parentSet.has(sid))) {
      familyDomainErrors.push(
        '부모(양부모 포함)로 지정한 인물을 동시에 배우자로 지정할 수 없습니다.',
      )
    }

    // 상위 직계 존속(조부모 등) 및 하위 직계 비속(자녀·손자녀 등) 집합 도출
    const higherAncestorSet = new Set<string>(
      (editFamilyCache.ancestorIds ?? []).filter(
        (id) => Boolean(id) && id !== editPersonId && !parentSet.has(id),
      ),
    )
    const ancUpQueue = [...parentSlots, ...higherAncestorSet]
    const seenAncUp = new Set<string>(editPersonId ? [editPersonId] : [])
    while (ancUpQueue.length > 0) {
      const cur = ancUpQueue.shift()!
      if (!cur || seenAncUp.has(cur)) continue
      seenAncUp.add(cur)
      if (!parentSet.has(cur)) higherAncestorSet.add(cur)
      const node = personById.get(cur) as
        | (PersonResponseDto & {
            adoptiveFatherId?: string | null
            adoptiveMotherId?: string | null
          })
        | undefined
      if (!node) continue
      for (const nextP of [
        node.fatherId,
        node.motherId,
        node.adoptiveFatherId,
        node.adoptiveMotherId,
      ]) {
        if (nextP && !seenAncUp.has(nextP)) ancUpQueue.push(nextP)
      }
    }

    const descendantSet = new Set<string>(
      (editFamilyCache.descendantIds ?? []).filter(
        (id) => Boolean(id) && id !== editPersonId,
      ),
    )
    if (editPersonId) {
      const childrenByParent = new Map<string, string[]>()
      for (const p of personById.values()) {
        const pExt = p as PersonResponseDto & {
          adoptiveFatherId?: string | null
          adoptiveMotherId?: string | null
        }
        for (const pid of [
          pExt.fatherId,
          pExt.motherId,
          pExt.adoptiveFatherId,
          pExt.adoptiveMotherId,
        ]) {
          if (!pid || pid === pExt.id) continue
          const list = childrenByParent.get(pid) ?? []
          if (!list.includes(pExt.id)) list.push(pExt.id)
          childrenByParent.set(pid, list)
        }
      }
      const downQueue = [editPersonId, ...descendantSet]
      const seenDown = new Set<string>()
      while (downQueue.length > 0) {
        const cur = downQueue.shift()!
        if (!cur || seenDown.has(cur)) continue
        seenDown.add(cur)
        if (cur !== editPersonId) descendantSet.add(cur)
        for (const cid of childrenByParent.get(cur) ?? []) {
          if (!seenDown.has(cid)) downQueue.push(cid)
        }
      }
    }

    if (parentSlots.some((pid) => descendantSet.has(pid))) {
      familyDomainErrors.push(
        '부모/조상 관계에 순환이 생깁니다 — 직계 비속(자녀·손자녀 등)을 부모로 지정할 수 없습니다.',
      )
    }
    if (
      activeSpouseIds.some(
        (sid) => higherAncestorSet.has(sid) || descendantSet.has(sid),
      )
    ) {
      familyDomainErrors.push(
        '직계 존비속(조부모·자녀·손자녀 등)을 배우자로 지정할 수 없습니다.',
      )
    }

    // 수정 모드 역방향 검증: 기존 자녀와의 성별 정합성 및 친자녀 출생연도 역전 차단
    if (editPersonId) {
      const selfGenderUpper = gender.trim().toUpperCase()
      const directChildren = Array.from(personById.values()).filter((p) => {
        const pExt = p as PersonResponseDto & {
          adoptiveFatherId?: string | null
          adoptiveMotherId?: string | null
        }
        return (
          pExt.fatherId === editPersonId ||
          pExt.motherId === editPersonId ||
          pExt.adoptiveFatherId === editPersonId ||
          pExt.adoptiveMotherId === editPersonId
        )
      })
      if (
        selfGenderUpper === 'FEMALE' &&
        directChildren.some((c) => {
          const cExt = c as PersonResponseDto & {
            adoptiveFatherId?: string | null
          }
          return (
            cExt.fatherId === editPersonId ||
            cExt.adoptiveFatherId === editPersonId
          )
        })
      ) {
        familyDomainErrors.push(
          '이미 아버지(친부 또는 양부)로 등록된 자녀가 있어 성별을 여성으로 변경할 수 없습니다.',
        )
      }
      if (
        selfGenderUpper === 'MALE' &&
        directChildren.some((c) => {
          const cExt = c as PersonResponseDto & {
            adoptiveMotherId?: string | null
          }
          return (
            cExt.motherId === editPersonId ||
            cExt.adoptiveMotherId === editPersonId
          )
        })
      ) {
        familyDomainErrors.push(
          '이미 어머니(친모 또는 양모)로 등록된 자녀가 있어 성별을 남성으로 변경할 수 없습니다.',
        )
      }

      if (selfBirthSigned != null || selfDeathSigned != null) {
        let revBirthViolated = false
        let revMotherDeathViolated = false
        let revFatherDeathViolated = false
        for (const child of directChildren) {
          const isBioFather = child.fatherId === editPersonId
          const isBioMother = child.motherId === editPersonId
          if (!isBioFather && !isBioMother) continue
          const childBirthSigned = signedBirthOf(child)
          if (childBirthSigned == null) continue
          if (selfBirthSigned != null && selfBirthSigned >= childBirthSigned) {
            revBirthViolated = true
          }
          if (
            isBioMother &&
            selfDeathSigned != null &&
            selfDeathSigned < childBirthSigned
          ) {
            revMotherDeathViolated = true
          }
          if (
            isBioFather &&
            selfDeathSigned != null &&
            selfDeathSigned + 1 < childBirthSigned
          ) {
            revFatherDeathViolated = true
          }
        }
        if (revBirthViolated) {
          familyDomainErrors.push(
            '친부모의 출생 연도는 기존 친자녀의 출생 연도보다 앞서야 합니다.',
          )
        }
        if (revMotherDeathViolated) {
          familyDomainErrors.push(
            '친모의 사망 연도는 기존 친자녀의 출생 연도보다 이전일 수 없습니다.',
          )
        }
        if (revFatherDeathViolated) {
          familyDomainErrors.push(
            '친부의 사망 연도(+1년 유복자 범위)는 기존 친자녀의 출생 연도보다 이전일 수 없습니다.',
          )
        }
      }
    }

    if (parentSet.size > 0 && activeSpouseIds.length > 0) {
      const hasSiblingSpouse = activeSpouseIds.some((sid) => {
        const sp = personById.get(sid) as
          | (PersonResponseDto & {
              adoptiveFatherId?: string | null
              adoptiveMotherId?: string | null
            })
          | undefined
        if (!sp) return false
        return [
          sp.fatherId,
          sp.motherId,
          sp.adoptiveFatherId,
          sp.adoptiveMotherId,
        ].some((pid) => Boolean(pid) && parentSet.has(pid!))
      })
      if (hasSiblingSpouse) {
        familyDomainErrors.push(
          '형제자매(이복·이부·입양형제 포함)를 배우자로 지정할 수 없습니다.',
        )
      }
    }

    if (
      orphanSpouseMeta ||
      badSpouseDate ||
      duplicateSpouse ||
      familyDomainErrors.length > 0
    ) {
      setFamilyOpen(true)
      const parts: string[] = [...familyDomainErrors]
      if (orphanSpouseMeta)
        parts.push(
          '배우자가 선택되지 않은 행에 혼인일·서열·메모가 입력되어 있습니다. 배우자를 선택하거나 행을 비워주세요.',
        )
      if (badSpouseDate)
        parts.push('배우자 혼인 종료일이 시작일보다 빠른 행이 있습니다.')
      if (duplicateSpouse)
        parts.push(
          '같은 배우자가 여러 행에 있습니다. 한 배우자는 한 행에만 두고 서열·혼인일은 그 행에서 갱신해 주세요.',
        )
      e._form = [e._form, ...parts].filter(Boolean).join(' ')
    }
    setErrors(e)
    return e
  }

  // ─── Payload ───────────────────────────────────────────────────────────────
  /**
   * 배우자 관계 payload.
   * - 신규: 첫 배우자 입력이 있으면 단건, 없으면 미전송(undefined).
   * - 수정: 서버가 배열 수신 시 통째 교체(deleteMany→createMany)하므로 hydration에 보존한
   *   전체 관계(결혼 시작/종료일·둘째 이후 배우자)를 그대로 왕복시키고,
   *   폼이 편집하는 첫 관계만 교체한다. 이미 관계가 있던 인물을 고르면 결혼일은 유지.
   */
  const buildSpouseRelations = (): SpouseRelationInput[] | undefined => {
    // 파츠 행 → 전송 형상. 구형 draft 스냅샷 행도 normalize로 승격.
    // 배우자 미선택(빈) 행은 제외 + 같은 배우자 중복 페어 제거.
    const seen = new Set<string>()
    const rows = spouseRows
      .filter((row) => {
        if (!row.spouseId || seen.has(row.spouseId)) return false
        seen.add(row.spouseId)
        return true
      })
      .map((raw) => {
        const row = normalizeSpouseRow(raw)
        const rank = row.rank || null
        const isAsymmetricRank =
          rank === 'PRIMARY' || rank === 'SECONDARY' || rank === 'CONCUBINE'
        const selfGender = gender.trim().toUpperCase()
        const spouseGender = (
          personById.get(row.spouseId)?.gender ?? ''
        ).toUpperCase()
        const isSelfDefaultHolder =
          (selfGender === 'FEMALE' && spouseGender !== 'FEMALE') ||
          (spouseGender === 'MALE' && selfGender !== 'MALE')
        const inferredHolderId =
          isAsymmetricRank && editPersonId
            ? isSelfDefaultHolder
              ? editPersonId
              : row.spouseId
            : isAsymmetricRank && !isSelfDefaultHolder
              ? row.spouseId
              : null
        const validRowRankHolderId =
          row.rankHolderId &&
          (row.rankHolderId === row.spouseId ||
            (editPersonId != null && row.rankHolderId === editPersonId))
            ? row.rankHolderId
            : null
        const resolvedRankHolderId = !isAsymmetricRank
          ? rank === 'CONSORT' && validRowRankHolderId
            ? validRowRankHolderId
            : row.rankHolderId
              ? null
              : undefined
          : (validRowRankHolderId ?? inferredHolderId ?? undefined)
        return {
          spouseId: row.spouseId,
          // 폼 파츠 → 구조화 DateInfo 전송(BC·연단위 보존, 정밀도 사다리). 레거시 ISO 채널은 미사용.
          marriageStart: partialPartsToDateInfo(row.start) ?? null,
          marriageEnd: partialPartsToDateInfo(row.end) ?? null,
          marriageRank: rank,
          marriageEndReason: row.endReason || null,
          // 기존에 귀속 주체(rankHolderId)가 기록된 경우 보존하고, 신규 지정 시 성별 기준 추론하며, 비대칭 서열 해제 시 null로 정리
          ...(resolvedRankHolderId !== undefined
            ? { rankHolderId: resolvedRankHolderId }
            : {}),
          note: row.note?.trim() ? row.note.trim() : null,
        }
      })
    // 수정 모드: 항상 배열 전송(빈 배열이면 전체 제거). 신규: 채워진 행만.
    if (!isEditMode) return rows.length ? rows : undefined
    return rows
  }

  const buildPayload = (
    uploadedProfileUrl?: string,
    options?: { clearProfileImage?: boolean },
  ): CreatePersonInput => {
    let profileImageField: string | null | undefined
    if (uploadedProfileUrl !== undefined) {
      profileImageField = uploadedProfileUrl.trim() || undefined
    } else if (options?.clearProfileImage && isEditMode) {
      profileImageField = null
    } else {
      profileImageField = profileImageUrl.trim() || undefined
    }
    const normalizedNameFields = normalizePersonNamePayloadFields({
      name,
      surname,
      middleName,
      nameFormat,
      originalName,
      surnameMeaning,
      nameMeaning,
      middleNameMeaning,
    })
    const input: CreatePersonInput = {
      ...normalizedNameFields,
      gender: gender || null,
      profileImageUrl:
        profileImageField === null
          ? (null as unknown as CreatePersonInput['profileImageUrl'])
          : profileImageField || null,
      countryId: countryId || undefined,
      historicalCountryId: historicalCountryId || undefined,
      // 수정 모드: 항상 배열 전송(빈 배열이면 추가 소속 제거). 신규: 채워진 행만.
      countryAffiliations:
        isEditMode || countryAffiliations.length
          ? countryAffiliations
              .filter((r) => r.countryId || r.historicalCountryId)
              .map((r) => ({
                affiliationType: r.affiliationType,
                countryId: r.countryId,
                historicalCountryId: r.historicalCountryId,
                startDate: r.startDate,
                endDate: r.endDate,
                // 정렬 메타 왕복 — 미전송 시 서버가 전부 1로 재기록(평탄화)함.
                priority: r.priority,
                note: r.note,
              }))
          : undefined,
      // 별칭(아명·출생명 등). 수정: 항상 전송(빈 배열이면 전부 제거). 신규: 채워진 행만.
      nicknames:
        isEditMode || nicknameRows.some((row) => row.nickname.trim())
          ? nicknameRows
              .filter((row) => row.nickname.trim())
              .map((row, idx) => ({
                nickname: row.nickname.trim(),
                // 스냅샷 draft에 남은 레거시 자유 문자열도 토큰으로 — 서버 @IsEnum 400 방지
                type: normalizeNicknameType(row.type) || undefined,
                priority: idx,
                reason: row.reason.trim() || undefined,
              }))
          : undefined,
      birthCityId: birthCityId || undefined,
      deathCityId: deathCityId || undefined,
      birthAdminDivisionId: birthPlace?.adminDivisionId || undefined,
      deathAdminDivisionId: deathPlace?.adminDivisionId || undefined,
      birthPlaceId: birthPlace?.placeId || null,
      deathPlaceId: deathPlace?.placeId || null,
      burialPlaceId: burialPlace?.placeId || null,
      birthPlaceHistoricalLabel:
        birthHistoricalLabel.trim() ||
        (birthPlace?.isManual ? birthPlace.shortName : null),
      deathPlaceHistoricalLabel:
        deathHistoricalLabel.trim() ||
        (deathPlace?.isManual ? deathPlace.shortName : null),
      burialPlaceHistoricalLabel:
        burialHistoricalLabel.trim() ||
        (burialPlace?.isManual ? burialPlace.shortName : null),
      burialNote: burialNote.trim() || null,
      birthPlaceText:
        birthHistoricalLabel.trim() || birthPlace?.shortName || null,
      deathPlaceText:
        deathHistoricalLabel.trim() || deathPlace?.shortName || null,
      personPlaces: (() => {
        const rows: any[] = []
        if (
          birthPlace?.placeId ||
          birthPlace?.shortName ||
          birthHistoricalLabel.trim()
        ) {
          rows.push({
            role: 'BIRTH',
            placeId: birthPlace?.placeId ?? null,
            historicalLabel:
              birthHistoricalLabel.trim() || birthPlace?.shortName || null,
            estimateRole: 'PREFERRED',
            certainty: 'CERTAIN',
            sortOrder: 0,
          })
        }
        if (
          deathPlace?.placeId ||
          deathPlace?.shortName ||
          deathHistoricalLabel.trim()
        ) {
          rows.push({
            role: 'DEATH',
            placeId: deathPlace?.placeId ?? null,
            historicalLabel:
              deathHistoricalLabel.trim() || deathPlace?.shortName || null,
            estimateRole: 'PREFERRED',
            certainty: 'CERTAIN',
            sortOrder: 0,
          })
        }
        if (
          burialPlace?.placeId ||
          burialPlace?.shortName ||
          burialHistoricalLabel.trim()
        ) {
          rows.push({
            role: 'BURIAL',
            placeId: burialPlace?.placeId ?? null,
            historicalLabel:
              burialHistoricalLabel.trim() || burialPlace?.shortName || null,
            estimateRole: 'PREFERRED',
            certainty: 'CERTAIN',
            sortOrder: 0,
          })
        }
        for (const extra of preservedExtraPlaces) {
          rows.push({
            role: extra.role,
            placeId: extra.placeId ?? null,
            historicalLabel: extra.historicalLabel ?? null,
            countryId: extra.countryId ?? null,
            historicalCountryId: extra.historicalCountryId ?? null,
            estimateRole: extra.estimateRole ?? 'ALTERNATIVE',
            certainty: extra.certainty ?? 'CERTAIN',
            note: extra.note ?? null,
            sortOrder: extra.sortOrder ?? 1,
          })
        }
        return rows
      })(),
      dynastyId: dynastyId || undefined,
      religionId: religionId || undefined,
      fatherId: fatherId || undefined,
      motherId: motherId || undefined,
      adoptiveFatherId: adoptiveFatherId || undefined,
      adoptiveMotherId: adoptiveMotherId || undefined,
      illegitimate,
      birthOrder: (() => {
        const parsed = parseInt(birthOrder.trim(), 10)
        return birthOrder.trim() && !isNaN(parsed) && parsed >= 1
          ? parsed
          : null
      })(),
      genderBirthOrder: (() => {
        const parsed = parseInt(genderBirthOrder.trim(), 10)
        return genderBirthOrder.trim() && !isNaN(parsed) && parsed >= 1
          ? parsed
          : null
      })(),
      // 신규: 첫 배우자만 / 수정: 보존된 전체 관계를 왕복(첫 관계만 교체, 비우면 첫 관계 제거).
      spouseRelations: buildSpouseRelations(),
      isBirthDateUnknown,
      isDeathDateUnknown,
      // 미상↔추정 배타(클라 1차) — 서버도 정규화하나 페이로드에서 선반영.
      isBirthDateApproximate: isBirthDateUnknown
        ? false
        : isBirthDateApproximate,
      isDeathDateApproximate:
        isAlive || isDeathDateUnknown ? false : isDeathDateApproximate,
      isAlive,
      // 생존중일 때는 사망 상세를 강제로 비움 — UI에서 숨겨도 state에 남아 있을 수 있어 명시 nullify.
      deathType: isAlive ? null : deathType || null,
      deathCause: isAlive ? null : deathCause.trim() || null,
      deathNote: isAlive ? null : deathNote.trim() || null,
      birthNote: birthNote.trim() || null,
      // 약력 — 신규는 채웠을 때만, 수정은 바뀌었을 때만(서식 약력·손대지 않은 약력은 그대로 둔다)
      ...(isEditMode
        ? biography !== loadedBiographyRef.current &&
          !biographyHasMarkup(loadedBiographyRef.current)
          ? { biography: biography.trim() } // 비우면 빈 문자열로 지운다
          : {}
        : biography.trim()
          ? { biography: biography.trim() }
          : {}),
    }
    if (!isBirthDateUnknown && birthYear.trim()) {
      const y = parseInt(birthYear, 10)
      if (!isNaN(y)) {
        input.birth = {
          era: birthEra,
          year: y,
          month: birthMonth ? parseInt(birthMonth, 10) : undefined,
          day: birthDay ? parseInt(birthDay, 10) : undefined,
        }
      }
    }
    if (!isDeathDateUnknown && deathYear.trim()) {
      const y = parseInt(deathYear, 10)
      if (!isNaN(y)) {
        input.death = {
          era: deathEra,
          year: y,
          month: deathMonth ? parseInt(deathMonth, 10) : undefined,
          day: deathDay ? parseInt(deathDay, 10) : undefined,
        }
      }
    }
    // 활동시기(floruit) — 값 유무와 무관하게 왕복(수정 시 해제 = null). 생몰이 있으면 표시엔 무시되나 저장은 보존.
    const floruitStart = parseInt(floruitStartYear, 10)
    const floruitEnd = parseInt(floruitEndYear, 10)
    input.floruitStartYear =
      floruitStartYear.trim() && !isNaN(floruitStart) ? floruitStart : null
    input.floruitEndYear =
      floruitEndYear.trim() && !isNaN(floruitEnd) ? floruitEnd : null
    // era는 floruit 연도가 있을 때만 기록 — 모든 인물의 era 컬럼이 'AD'로 오염되지 않게.
    input.floruitEra =
      input.floruitStartYear != null || input.floruitEndYear != null
        ? floruitEra
        : null
    return input
  }

  // ─── Submit ───────────────────────────────────────────────────────────────
  /**
   * plain Enter 조기 제출 차단 — 다중 섹션 롱폼에서 반복행/선택 입력 중 Enter가 폼 전체를
   * 제출해버리는 사고를 막는다. 명시적 제출은 푸터 버튼·⌘Enter로만. 단,
   * (1) textarea·(2) 필수 이름 입력에서의 Enter는 관습상 허용, (3) 콤보/모달 자체 Enter는
   * 그 컴포넌트가 이미 preventDefault하므로 이 가드가 간섭하지 않는다(중복 preventDefault 무해).
   */
  const handleFormKeyDown = (event: React.KeyboardEvent<HTMLFormElement>) => {
    if (
      event.key !== 'Enter' ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey
    ) {
      return
    }
    const target = event.target as HTMLElement
    const tag = target.tagName?.toLowerCase()
    if (tag !== 'input') return // textarea·select·button 등은 브라우저 기본 유지
    // 필수 이름 필드에서의 Enter만 관습적 제출 허용(그 외 input은 조기 제출 차단).
    if (target.dataset.jumpTarget === 'name') return
    event.preventDefault()
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (e.target !== e.currentTarget) return
    // 재진입 가드 — 버튼 disabled·⌘Enter 가드와 별개로 핸들러 자체에서도 이중 제출 차단.
    if (isSubmitting || uploadingThumbnail) return
    const validationErrors = validate()
    if (Object.keys(validationErrors).length > 0) {
      // 검증 실패 시 첫 오류 필드로 스크롤·포커스 — 긴 폼에서 놓치지 않도록.
      // (성별 SegmentControl처럼 aria-invalid를 렌더하지 않는 컨트롤은 data-field-error/data-jump-target으로 매칭)
      const firstErrorKey = [
        'name',
        'countryId',
        'gender',
        'birth',
        'death',
        '_form',
      ].find((key) => Boolean(validationErrors[key]))
      const firstErrorMessage =
        (firstErrorKey ? validationErrors[firstErrorKey] : undefined) ??
        Object.values(validationErrors)[0]
      // 단계형 모달 — 오류 칸이 숨은 단계에 있으면 그 단계를 먼저 연다(아래 rAF 포커스가 닿게).
      onInvalidSubmit?.(firstErrorKey)

      requestAnimationFrame(() => {
        const root = formRef.current
        let el: HTMLElement | null = null
        if (root && firstErrorKey && firstErrorKey !== '_form') {
          if (
            firstErrorKey === 'name' ||
            firstErrorKey === 'countryId' ||
            firstErrorKey === 'gender'
          ) {
            el = root.querySelector<HTMLElement>(
              `[data-jump-target="${firstErrorKey}"]`,
            )
          } else if (firstErrorKey === 'birth') {
            el = document.getElementById(fid('birth-date'))
          } else if (firstErrorKey === 'death') {
            el = document.getElementById(fid('death-date'))
          }
        }
        if (!el && root) {
          el = root.querySelector<HTMLElement>(
            '[aria-invalid="true"], [data-field-error="true"]',
          )
        }
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' })
          const focusable = el.matches('input, button, select, textarea')
            ? el
            : (el.querySelector<HTMLElement>(
                'input:not([disabled]), button:not([disabled]), select:not([disabled]), textarea:not([disabled])',
              ) ?? el)
          focusable.focus?.()
        } else if (validationErrors._form) {
          // 필드 앵커가 없는 _form-only 실패(배우자 orphan·중복·기간역전 등)는
          // 스크롤이 착지할 곳이 없어 제출이 '먹통'처럼 보인다 → 최상단 TopAlert로 폴백 스크롤.
          layoutRef.current?.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          })
        }
      })
      // 2단 분할 레이아웃이나 하단 스크롤 상태에서도 왜 등록이 막혔는지 즉시 알 수 있도록 토스트 피드백 보장.
      if (firstErrorMessage) {
        notify.error(firstErrorMessage)
      }
      return
    }
    setIsSubmitting(true)
    onSubmittingChange?.(true)
    let profileImageUploadedThisSubmit = false
    try {
      let uploadedProfileUrl: string | undefined
      if (pendingThumbnailFile) {
        setUploadingThumbnail(true)
        try {
          const res = await uploadImage(pendingThumbnailFile, 'persons')
          uploadedProfileUrl = res.url
          profileImageUploadedThisSubmit = true
          setProfileImageUrl(res.url)
          setThumbnailObjectUrl(null)
          setPendingThumbnailFile(null)
          setThumbnailMarkedForRemoval(false)
        } finally {
          setUploadingThumbnail(false)
        }
      }
      const clearProfileImage =
        isEditMode &&
        thumbnailMarkedForRemoval &&
        uploadedProfileUrl === undefined
      const payload = buildPayload(uploadedProfileUrl, {
        clearProfileImage,
      })
      const createPayload =
        payload.profileImageUrl === null
          ? { ...payload, profileImageUrl: undefined }
          : payload
      if (isEditMode && editPersonId) {
        // 수정 모드: 비운 FK·생몰일은 명시적 null로 전송해 서버에서 해제.
        // (PATCH 계약: undefined = 변경 없음 — 키를 생략하면 기존 값이 남아 재진입 시 부활)
        const updatePayload: UpdatePersonInput = {
          ...payload,
          // 주 국적 두 필드 모두 명시 null로 해제 — 현대↔역사 전환 시 반대편 FK가 서버에 잔존(시한폭탄)하는 것 방지.
          countryId: countryId || null,
          historicalCountryId: historicalCountryId || null,
          dynastyId: dynastyId || null,
          religionId: religionId || null,
          fatherId: fatherId || null,
          motherId: motherId || null,
          adoptiveFatherId: adoptiveFatherId || null,
          adoptiveMotherId: adoptiveMotherId || null,
          birthCityId: birthCityId || null,
          deathCityId: deathCityId || null,
          // 행정구역도 명시 null로 — cityId만 null 처리하면 장소를 비워도 기존 adminDivisionId가 서버에 잔존한다.
          birthAdminDivisionId: birthPlace?.adminDivisionId || null,
          deathAdminDivisionId: deathPlace?.adminDivisionId || null,
          birthPlaceId: birthPlace?.placeId || null,
          deathPlaceId: deathPlace?.placeId || null,
          burialPlaceId: burialPlace?.placeId || null,
          birthPlaceHistoricalLabel: payload.birthPlaceHistoricalLabel ?? null,
          deathPlaceHistoricalLabel: payload.deathPlaceHistoricalLabel ?? null,
          burialPlaceHistoricalLabel:
            payload.burialPlaceHistoricalLabel ?? null,
          burialNote: payload.burialNote ?? null,
          personPlaces: payload.personPlaces,
          // 날짜가 비워졌으면(미상·생존 전환 포함) null = 해제.
          // isAlive·isDeathDateUnknown 플래그 수신 시 서버도 함께 클리어(이중 안전장치).
          birth: payload.birth ?? null,
          death: payload.death ?? null,
          // 낙관적 동시성(CC1) — 로드 시점 대비 서버가 바뀌었으면 409로 덮어쓰기 차단.
          expectedUpdatedAt: loadedUpdatedAtRef.current ?? undefined,
        }
        await updatePerson(editPersonId, updatePayload)
        notify.success('인물 정보가 수정되었습니다.')
        setIsDirty(false)
        draft.discardDraft()
        // onSuccess가 닫기/이동을 책임진다(모달=onClose, 페이지=상세로 이동).
        // 둘 다 호출하면 페이지 모드에서 상세 이동 직후 navigate(-1)로 되돌아가는 이중 내비게이션이 생김.
        if (onSuccess) onSuccess(editPersonId)
        else onCancel()
      } else {
        const created = await createPerson(createPayload)
        notify.success('인물이 등록되었습니다.')
        // 게이미피케이션 즉시 갱신 + 완성도 보너스 피드백 (사진·약력·출생연도)
        onContentRegistered(
          (created.profileImageUrl ? 1 : 0) +
            (created.biography ? 1 : 0) +
            (created.birthYear != null ? 1 : 0),
        )
        setIsDirty(false)
        draft.discardDraft()
        // 캐시 무효화 전용 콜백 — onSuccess를 여기서 부르면 호출부가 모달을 닫거나 페이지를
        // 이동시켜 아래 다이얼로그가 그려지기 전에 폼이 언마운트된다. 닫기/이동은
        // 다이얼로그 응답 후(handleClosePostSuccess)에 실행.
        onCreated?.(created.id)
        // 등록 성공 → 사용자에게 후속 액션 다이얼로그로 분기 (이전 "또 등록" 체크박스 대체).
        // 등록한 인물을 로컬 풀과 직전 등록 칩에 미리 누적 — "다른 인물 등록" 선택 시 즉시 활용.
        setRecentlyRegistered((prev) => {
          const without = prev.filter((p) => p.id !== created.id)
          return [created, ...without].slice(0, 5)
        })
        setPersons((prev) => {
          if (prev.some((p) => p.id === created.id)) return prev
          return [...prev, created]
        })
        if (continueAfterSaveRef.current) {
          continueAfterSaveRef.current = false
          preserveCountryIdRef.current =
            countryId || historicalCountryId
              ? { countryId, historicalCountryId }
              : null
          draftResumedRef.current = false
          setResetCounter((prev) => prev + 1)
          // 다음 인물은 이름부터 — 단계형이면 1단계로 먼저 돌려놔야 성 칸에 포커스가 간다
          onRequestWizardStep?.(1)
          requestAnimationFrame(() => {
            document.getElementById(fid('surname'))?.focus()
          })
          return
        }
        if (onCreatedAdvance) {
          // 단계형 모달 — 완료 다이얼로그 대신 재위·재임 단계로. 다음 인물 등록은 핸들(registerAnother)이 맡는다.
          onCreatedAdvance({
            id: created.id,
            displayName: getPersonDisplayName(created),
            countryId,
            historicalCountryId,
            aiTenures: aiTenureSuggestionsRef.current,
            aiRelationships: aiRelationshipSuggestionsRef.current,
          })
          return
        }
        setLastCreatedPerson(created)
        setShowRegisterAgainDialog(true)
      }
    } catch (err: any) {
      // 낙관적 동시성 충돌(409, CC1) — 다른 세션이 먼저 저장.
      // 여기서 토큰(loadedUpdatedAtRef)을 서버 최신값으로 자동 갱신하면, 사용자가 아무것도
      // 안 고치고 재저장해도 토큰이 일치해 통과 → 상대 세션 변경이 무성 덮어써진다(낙관동시성이
      // 1회성 speed bump로 무력화). 따라서 토큰은 스테일로 유지해(=재저장이 계속 409로 막힘)
      // '최신 내용 불러오기'(handleReloadAfterConflict)로 재하이드레이션한 뒤에만 진행하게 한다.
      if (err?.status === 409) {
        setShowConflictReload(true)
        const conflictMsg =
          '다른 곳에서 이 인물이 먼저 수정되었습니다. 아래 ‘최신 내용 불러오기’로 최신 내용을 확인한 뒤 다시 저장해 주세요.'
        setErrors((prev) => ({ ...prev, _form: conflictMsg }))
        notify.error(conflictMsg)
        return
      }
      const base =
        err?.message ??
        (isEditMode ? '수정에 실패했습니다.' : '등록에 실패했습니다.')
      const extra = profileImageUploadedThisSubmit
        ? isEditMode
          ? ' 이미지는 업로드되었습니다. 저장을 다시 시도해 주세요.'
          : ' 이미지는 업로드되었습니다. 등록을 다시 시도해 주세요.'
        : ''
      setErrors((prev) => ({ ...prev, _form: base + extra }))
      notify.error(base + extra)
    } finally {
      setIsSubmitting(false)
      onSubmittingChange?.(false)
      setUploadingThumbnail(false)
    }
  }

  // 4가지 상태(업로드 중 / 제출 중 / 수정 / 신규) 중 하나의 라벨을 lookup으로 결정.
  // 진입점(모달/페이지) 간 제출 라벨 단일 출처 — 모달 wrapper의 '수정 완료'/'인물 등록'과 일치.
  const submitButtonLabel = uploadingThumbnail
    ? '이미지 업로드 중…'
    : isSubmitting
      ? isEditMode
        ? '저장 중…'
        : '등록 중…'
      : isEditMode
        ? '수정 완료'
        : '인물 등록'

  // 이 컴포넌트는 폼 본체만 렌더한다 — 머리·단계 목록·푸터는 PersonRegisterWizard가 그린다(모달·페이지 공용).
  React.useEffect(() => {
    onSubmitLabelChange?.(submitButtonLabel)
  }, [submitButtonLabel, onSubmitLabelChange])

  /**
   * 좌측 scroll-spy 인덱스용 섹션 목록 — 본문의 data-form-section 앵커와 id가 일치.
   * 접기 제거로 4개 챕터(기본 정보·생애·가문/종교/국가·가족)가 항상 노출되므로 무조건 emit한다.
   * (이름 상세는 '기본 정보', 출생지/사망지·사망 상세는 '생애' 챕터로 흡수됨.)
   */
  const onSectionsChangeRef = useRef(onSectionsChange)
  onSectionsChangeRef.current = onSectionsChange
  /** 직전 emit한 섹션 시그니처 — 타이핑마다 동일 내용을 재전송해 부모를 리렌더하지 않도록. */
  const lastSectionsKeyRef = useRef('')
  useEffect(() => {
    const sections: { id: string; label: string; filled?: boolean }[] = [
      {
        id: 'basic',
        label: '기본 정보',
        // 성(surname)·이름 상세는 선택 — 완료 배지는 필수(이름·성별·국적)만으로 판정.
        filled: !!name && !!gender && !!primaryCountryId,
      },
      {
        id: 'life',
        // 생몰 날짜(essentials) + 출생지/사망지·사망 상세(details)를 한 챕터로 흡수.
        label: '생애',
        filled:
          !!birthYear ||
          isBirthDateUnknown ||
          !!deathYear ||
          isDeathDateUnknown ||
          !!birthPlace ||
          !!deathPlace ||
          !!deathCause ||
          !!deathNote,
      },
      {
        id: 'biography',
        label: '약력',
        filled: !!biography.trim(),
      },
      {
        id: 'affiliation',
        label: '소속',
        filled: !!dynastyId || !!religionId || countryAffiliations.length > 0,
      },
      {
        id: 'family',
        label: '가족',
        filled:
          !!fatherId ||
          !!motherId ||
          !!adoptiveFatherId ||
          !!adoptiveMotherId ||
          spouseRows.length > 0,
      },
    ]
    // id·label·filled가 실제로 바뀐 경우에만 부모로 전달 (불필요한 리렌더 차단).
    const key = sections.map((s) => `${s.id}:${s.filled ? 1 : 0}`).join('|')
    if (key === lastSectionsKeyRef.current) return
    lastSectionsKeyRef.current = key
    onSectionsChangeRef.current?.(sections)
  }, [
    name,
    gender,
    primaryCountryId,
    birthYear,
    isBirthDateUnknown,
    deathYear,
    isDeathDateUnknown,
    birthPlace,
    deathPlace,
    deathCause,
    deathNote,
    dynastyId,
    religionId,
    countryAffiliations,
    fatherId,
    motherId,
    adoptiveFatherId,
    adoptiveMotherId,
    spouseRows,
  ])

  const affiliationSectionCount = useMemo(
    () =>
      (dynastyId ? 1 : 0) +
      (religionId ? 1 : 0) +
      countryAffiliations.filter((r) => r.countryId || r.historicalCountryId)
        .length,
    [dynastyId, religionId, countryAffiliations],
  )

  const familySectionCount = useMemo(
    () =>
      (fatherId ? 1 : 0) +
      (motherId ? 1 : 0) +
      (adoptiveFatherId ? 1 : 0) +
      (adoptiveMotherId ? 1 : 0) +
      spouseRows.filter((r) => r.spouseId).length,
    [fatherId, motherId, adoptiveFatherId, adoptiveMotherId, spouseRows],
  )

  const lifeFilled = Boolean(
    birthYear.trim() ||
    isBirthDateUnknown ||
    deathYear.trim() ||
    isDeathDateUnknown ||
    isAlive ||
    birthPlace ||
    deathPlace ||
    birthNote.trim() ||
    deathCause.trim() ||
    deathNote.trim(),
  )


  const affiliationSummaryBadge = useMemo(() => {
    const parts: string[] = []
    if (dynastyId) {
      const dynName = dynasties.find((d) => d.id === dynastyId)?.name
      parts.push(dynName || '가문')
    }
    if (religionId) {
      const relName = religions.find((r) => r.id === religionId)?.name
      parts.push(relName || '종교')
    }
    const extraCount = countryAffiliations.filter(
      (r) => r.countryId || r.historicalCountryId,
    ).length
    if (extraCount > 0) parts.push(`추가 국가 ${extraCount}개`)
    return parts.length > 0 ? parts.join(' · ') : null
  }, [dynastyId, dynasties, religionId, religions, countryAffiliations])

  const familySummaryBadge = useMemo(() => {
    const parentCount = [
      fatherId,
      motherId,
      adoptiveFatherId,
      adoptiveMotherId,
    ].filter(Boolean).length
    const spouseCount = spouseRows.filter((r) => r.spouseId).length
    const parts: string[] = []
    if (parentCount > 0) parts.push(`부모 ${parentCount}명`)
    if (spouseCount > 0) parts.push(`배우자 ${spouseCount}명`)
    return parts.length > 0 ? parts.join(' · ') : null
  }, [fatherId, motherId, adoptiveFatherId, adoptiveMotherId, spouseRows])

  const onFormStateChangeRef = useRef(onFormStateChange)
  onFormStateChangeRef.current = onFormStateChange
  useEffect(() => {
    if (!onFormStateChangeRef.current) return
    const missingItems: Array<{
      target: 'name' | 'countryId' | 'gender'
      label: string
    }> = []
    if (!name.trim()) missingItems.push({ target: 'name', label: '이름' })
    if (!primaryCountryId)
      missingItems.push({ target: 'countryId', label: '국적' })
    if (!gender) missingItems.push({ target: 'gender', label: '성별' })
    const isValid = missingItems.length === 0
    onFormStateChangeRef.current({
      isEditMode,
      isLoading: isLoadingEdit,
      isSubmitting: isSubmitting || uploadingThumbnail,
      isValid,
      firstError: missingItems[0]?.label,
      firstErrorTarget: missingItems[0]?.target,
      missingCount: missingItems.length,
      draftSavedAt: draft.savedAt ?? pendingDraftSavedAt,
      lifeFilled,
      affiliationSectionCount,
      familySectionCount,
      isAiAssistOpen: aiPanelOpen,
      isAiAssistLoading: aiLoading,
      displayName: namePreview,
    })
  }, [
    isEditMode,
    isLoadingEdit,
    isSubmitting,
    uploadingThumbnail,
    name,
    primaryCountryId,
    gender,
    draft.savedAt,
    pendingDraftSavedAt,
    lifeFilled,
    affiliationSectionCount,
    familySectionCount,
    aiPanelOpen,
    aiLoading,
    namePreview,
  ])

  const showSurnameMeaning = Boolean(surname.trim() || surnameMeaning.trim())
  const showMiddleNameMeaning = Boolean(
    middleName.trim() || middleNameMeaning.trim(),
  )
  const nameMeaningColumnCount =
    1 + (showSurnameMeaning ? 1 : 0) + (showMiddleNameMeaning ? 1 : 0)

  const basicGroup = (
    <FormGroup id="person-form-group-basic" data-form-section="basic">
      <FormGroupTitle>
        <FormGroupIcon $tone="#6366f1" aria-hidden="true">
          <LuIdCard />
        </FormGroupIcon>
        기본 정보
        {namePreview && (
          <FormGroupSummaryBadge aria-live="polite">
            {namePreview}
          </FormGroupSummaryBadge>
        )}
      </FormGroupTitle>
      {/*
       * 프로필 머리 — 왼쪽 맨 위에 사진(아바타), 오른쪽에 성명·국적·성별.
       * 사진을 셋째 줄 업로드 띠에서 폼의 얼굴로 올려 '프로필을 만든다'는 느낌을 준다.
       * 아바타 열은 아래 행들의 라벨 열과 같은 x에서 끝나 필드 열이 한 줄로 맞는다.
       */}
      <ProfileHeader>
        <ProfileAvatarColumn>
          <ProfilePhotoField
            inputId="person-thumbnail-upload"
            hintId="person-thumbnail-hint"
            src={
              thumbnailObjectUrl ||
              (profileImageUrl.trim()
                ? getUploadImageUrl(profileImageUrl) || profileImageUrl
                : null)
            }
            pendingFile={pendingThumbnailFile}
            personName={namePreview}
            disabled={isSubmitting}
            onFile={acceptThumbnailFile}
            onRemove={() => {
              handleRemoveThumbnail()
              markDirty()
            }}
          />
        </ProfileAvatarColumn>
        <ProfileIdentity>
          {/* 성명 — 성·이름·중간이름 칸이 각자 라벨을 위에 둔다 */}
          <ProfileIdentityBlock>
            <InlineFields $template="minmax(90px, 0.8fr) minmax(140px, 1.4fr) minmax(110px, 1fr)">
              <NameCell>
                <FieldLabel htmlFor={fid('surname')}>성</FieldLabel>
                <FormInput
                  id={fid('surname')}
                  data-title-field
                  value={surname}
                  onChange={(changeEvent) =>
                    setSurname(changeEvent.target.value)
                  }
                  placeholder="홍 (없으면 비움)"
                />
              </NameCell>
              <NameCell>
                <FieldLabel htmlFor={fid('name')}>
                  이름<Required>*</Required>
                </FieldLabel>
                <FormInput
                  id={fid('name')}
                  data-title-field
                  value={name}
                  onChange={(changeEvent) => {
                    setName(changeEvent.target.value)
                    clearFieldError('name')
                  }}
                  onBlur={() => handleRequiredTextBlur('name', name)}
                  placeholder="길동"
                  data-jump-target="name"
                  aria-required
                  $error={!!errors.name}
                  aria-invalid={!!errors.name}
                  aria-describedby={errors.name ? fid('name-err') : undefined}
                />
              </NameCell>
              <NameCell>
                <FieldLabel htmlFor={fid('middleName')}>중간이름</FieldLabel>
                <FormInput
                  id={fid('middleName')}
                  data-title-field
                  value={middleName}
                  onChange={(changeEvent) =>
                    setMiddleName(changeEvent.target.value)
                  }
                  placeholder="없으면 비움"
                />
              </NameCell>
            </InlineFields>
            {errors.name && (
              <FieldError id={fid('name-err')} role="alert">
                <FiAlertCircle size={13} />
                <span>{errors.name}</span>
                {surname.trim() && !name.trim() && (
                  <FieldErrorActionBtn
                    type="button"
                    onClick={handleMoveSurnameToName}
                  >
                    &lsquo;{surname.trim()}&rsquo; 이름으로 옮기기
                  </FieldErrorActionBtn>
                )}
              </FieldError>
            )}
            {/* 성 또는 중간이름이 입력되었거나 표시 순서가 수동 지정된 경우에만 표시 순서 + 실시간 조합명 노출 */}
            {Boolean(
              surname.trim() || middleName.trim() || nameFormat !== 'auto',
            ) && (
              <NameOrderControl>
                <NameOrderLabel htmlFor={fid('nameFormat')}>
                  표시 순서
                </NameOrderLabel>
                <SegmentControl
                  appearance="chips"
                  value={nameFormat}
                  onChange={(v) => {
                    setNameFormat(v as 'auto' | 'korean' | 'western')
                    markDirty()
                  }}
                  options={[
                    {
                      value: 'auto',
                      label: `국가 기본 (${
                        (countryNameOrderById.get(primaryCountryId) ??
                          'korean') === 'western'
                          ? '이름·성'
                          : '성·이름'
                      })`,
                    },
                    { value: 'korean', label: '성·이름' },
                    { value: 'western', label: '이름·성' },
                  ]}
                  ariaLabel="이름 표시 순서"
                />
                {namePreview && (
                  <NamePreviewBadge aria-live="polite">
                    표시명 <strong>{namePreview}</strong>
                  </NamePreviewBadge>
                )}
              </NameOrderControl>
            )}
          </ProfileIdentityBlock>

          {/* 국적·성별 — 필수 2항목을 성명 바로 아래 한 줄 좌우 2열로 배치해 시선·탭 동선 단축 */}
          <ProfileIdentityBlock>
            <InlineFields $template="minmax(220px, 1.4fr) auto">
              <NameCell>
                <FieldLabel htmlFor={fid('countryId')}>
                  국적<Required>*</Required>
                </FieldLabel>
                <InlineSearchSelect
                  id={fid('countryId')}
                  dataJumpTarget="countryId"
                  ariaLabel="국적"
                  placeholder="국가 검색 (현대·역사)"
                  options={nationalityOptions}
                  value={nationalityValue}
                  selectedLabelFallback={countryName}
                  onChange={handleNationalityChange}
                  limit={COUNTRY_OPTION_LIMIT}
                  error={!!errors.countryId}
                  ariaInvalid={!!errors.countryId}
                  ariaDescribedBy={
                    errors.countryId ? fid('countryId-err') : undefined
                  }
                />
                {errors.countryId && (
                  <FieldError id={fid('countryId-err')} role="alert">
                    <FiAlertCircle size={13} />
                    {errors.countryId}
                  </FieldError>
                )}
              </NameCell>

              <NameCell>
                <FieldLabel htmlFor={fid('gender')}>
                  성별<Required>*</Required>
                </FieldLabel>
                <div
                  data-jump-target="gender"
                  data-field-error={errors.gender ? 'true' : undefined}
                  tabIndex={-1}
                >
                  <SegmentControl
                    appearance="chips"
                    value={gender || undefined}
                    onChange={(v) => {
                      setGender(v)
                      clearFieldError('gender')
                      markDirty()
                    }}
                    options={GENDER_OPTIONS.map((opt) => ({
                      value: opt.value,
                      label: opt.label,
                    }))}
                    error={!!errors.gender}
                    ariaLabel="성별"
                    ariaDescribedBy={
                      errors.gender ? fid('gender-err') : undefined
                    }
                  />
                </div>
                {errors.gender && (
                  <FieldError id={fid('gender-err')} role="alert">
                    <FiAlertCircle size={13} />
                    {errors.gender}
                  </FieldError>
                )}
              </NameCell>
            </InlineFields>
          </ProfileIdentityBlock>
          {!aiPanelOpen &&
            (namePreview.trim().length >= 2 || name.trim().length >= 2) &&
            (!primaryCountryId ||
              !gender ||
              (!birthYear.trim() &&
                !isBirthDateUnknown &&
                !floruitStartYear.trim())) && (
              <AiInlineQuickFillButton
                visible
                loading={aiLoading}
                subjectLabel={namePreview.trim() || name.trim()}
                onClick={() => {
                  const seed = namePreview.trim() || name.trim()
                  void runPersonAiAssist(seed, undefined, {
                    keepExisting: true,
                  })
                }}
              />
            )}
        </ProfileIdentity>
      </ProfileHeader>
    </FormGroup>
  )

  /**
   * 이름 상세 — 원어·뜻·별칭. 필수 칸(기본 정보) 바로 아래에 약력과 함께 둔다 — 이름이 두 단계로
   * 갈라지지 않게(2026-12-30). 빠른 등록(`basicOnly`)에선 둘 다 숨긴다.
   */
  const nameDetailGroup = (
    <FormGroup id="person-form-group-names" data-form-section="names">
      <FormGroupTitle>
        <FormGroupIcon $tone="#7c3aed" aria-hidden="true">
          <LuLanguages />
        </FormGroupIcon>
        이름 더 적기
      </FormGroupTitle>
      <FormRows>
        <FieldRow>
          <FieldLabel htmlFor={fid('originalName')}>이름 원어</FieldLabel>
          <FieldControl>
            <OriginalNameInputWrap>
              <FormInput
                id={fid('originalName')}
                value={originalName}
                onChange={(e) => setOriginalName(e.target.value)}
                placeholder="예: Franklin D. Roosevelt"
              />
            </OriginalNameInputWrap>
          </FieldControl>
        </FieldRow>

        <FieldRow>
          <FieldLabel htmlFor={fid('nameMeaning')}>이름의 뜻</FieldLabel>
          <FieldControl>
            {/* 해당 없는 칸(성·중간이름이 없는 인물)은 '(없음)' 비활성 칸으로 두지 않고 뺀다 — 값이 남아 있으면 유지 */}
            <InlineFields $cols={nameMeaningColumnCount}>
              {showSurnameMeaning && (
                <FormInput
                  id={fid('surnameMeaning')}
                  value={surnameMeaning}
                  onChange={(changeEvent) =>
                    setSurnameMeaning(changeEvent.target.value)
                  }
                  placeholder="성의 뜻"
                  aria-label="성의 뜻"
                />
              )}
              <FormInput
                id={fid('nameMeaning')}
                value={nameMeaning}
                onChange={(changeEvent) =>
                  setNameMeaning(changeEvent.target.value)
                }
                placeholder="이름의 뜻"
                aria-label="이름의 뜻"
              />
              {showMiddleNameMeaning && (
                <FormInput
                  id={fid('middleNameMeaning')}
                  value={middleNameMeaning}
                  onChange={(changeEvent) =>
                    setMiddleNameMeaning(changeEvent.target.value)
                  }
                  placeholder="중간이름의 뜻"
                  aria-label="중간이름의 뜻"
                />
              )}
            </InlineFields>
          </FieldControl>
        </FieldRow>

        <NicknameSection
          rows={nicknameRows}
          setRows={setNicknameRows}
          markDirty={markDirty}
        />
      </FormRows>
    </FormGroup>
  )

  const lifeGroup = (
    <FormGroup id="person-form-group-life" data-form-section="life">
      <FormGroupTitle>
        <FormGroupIcon $tone="#d97706" aria-hidden="true">
          <LuHourglass />
        </FormGroupIcon>
        생애
        {lifespanText && (
          <FormGroupSummaryBadge aria-live="polite">
            {lifespanText}
          </FormGroupSummaryBadge>
        )}
      </FormGroupTitle>
      <LifeSection
        mode="essentials"
        fid={fid}
        birthEra={birthEra}
        birthYear={birthYear}
        birthMonth={birthMonth}
        birthDay={birthDay}
        isBirthDateUnknown={isBirthDateUnknown}
        setIsBirthDateUnknown={setIsBirthDateUnknown}
        isBirthDateApproximate={isBirthDateApproximate}
        setIsBirthDateApproximate={setIsBirthDateApproximate}
        isDeathDateApproximate={isDeathDateApproximate}
        setIsDeathDateApproximate={setIsDeathDateApproximate}
        setShowBirthDateModal={setShowBirthDateModal}
        setBirthEra={setBirthEra}
        setBirthYear={setBirthYear}
        setBirthMonth={setBirthMonth}
        setBirthDay={setBirthDay}
        deathEra={deathEra}
        deathYear={deathYear}
        deathMonth={deathMonth}
        deathDay={deathDay}
        isAlive={isAlive}
        isDeathDateUnknown={isDeathDateUnknown}
        setShowDeathDateModal={setShowDeathDateModal}
        setDeathEra={setDeathEra}
        setDeathYear={setDeathYear}
        setDeathMonth={setDeathMonth}
        setDeathDay={setDeathDay}
        setDeathStatus={setDeathStatus}
        floruitStartYear={floruitStartYear}
        floruitEndYear={floruitEndYear}
        floruitEra={floruitEra}
        setFloruitStartYear={setFloruitStartYear}
        setFloruitEndYear={setFloruitEndYear}
        setFloruitEra={setFloruitEra}
        deathType={deathType}
        deathCause={deathCause}
        birthNote={birthNote}
        setBirthNote={setBirthNote}
        deathNote={deathNote}
        setDeathType={setDeathType}
        setDeathCause={setDeathCause}
        setDeathNote={setDeathNote}
        lifespanText={lifespanText}
        errors={errors}
        markDirty={markDirty}
        birthPickerOpen={showBirthDateModal}
        deathPickerOpen={showDeathDateModal}
      />
      <PlaceFields
        countryId={primaryCountryId}
        birthPlace={birthPlace}
        deathPlace={deathPlace}
        burialPlace={burialPlace}
        birthHistoricalLabel={birthHistoricalLabel}
        deathHistoricalLabel={deathHistoricalLabel}
        burialHistoricalLabel={burialHistoricalLabel}
        burialNote={burialNote}
        setBirthPlace={setBirthPlace}
        setDeathPlace={setDeathPlace}
        setBurialPlace={setBurialPlace}
        setBirthHistoricalLabel={setBirthHistoricalLabel}
        setDeathHistoricalLabel={setDeathHistoricalLabel}
        setBurialHistoricalLabel={setBurialHistoricalLabel}
        setBurialNote={setBurialNote}
        setBirthCityId={setBirthCityId}
        setDeathCityId={setDeathCityId}
        onCopyBirthToDeathPlace={handleCopyBirthToDeathPlace}
        markDirty={markDirty}
        placeHistory={placeHistory}
        onPlaceListOpen={loadPersons}
      />
      <LifeSection
        mode="details"
        fid={fid}
        birthEra={birthEra}
        birthYear={birthYear}
        birthMonth={birthMonth}
        birthDay={birthDay}
        isBirthDateUnknown={isBirthDateUnknown}
        setIsBirthDateUnknown={setIsBirthDateUnknown}
        isBirthDateApproximate={isBirthDateApproximate}
        setIsBirthDateApproximate={setIsBirthDateApproximate}
        isDeathDateApproximate={isDeathDateApproximate}
        setIsDeathDateApproximate={setIsDeathDateApproximate}
        setShowBirthDateModal={setShowBirthDateModal}
        setBirthEra={setBirthEra}
        setBirthYear={setBirthYear}
        setBirthMonth={setBirthMonth}
        setBirthDay={setBirthDay}
        deathEra={deathEra}
        deathYear={deathYear}
        deathMonth={deathMonth}
        deathDay={deathDay}
        isAlive={isAlive}
        isDeathDateUnknown={isDeathDateUnknown}
        setShowDeathDateModal={setShowDeathDateModal}
        setDeathEra={setDeathEra}
        setDeathYear={setDeathYear}
        setDeathMonth={setDeathMonth}
        setDeathDay={setDeathDay}
        setDeathStatus={setDeathStatus}
        floruitStartYear={floruitStartYear}
        floruitEndYear={floruitEndYear}
        floruitEra={floruitEra}
        setFloruitStartYear={setFloruitStartYear}
        setFloruitEndYear={setFloruitEndYear}
        setFloruitEra={setFloruitEra}
        deathType={deathType}
        deathCause={deathCause}
        birthNote={birthNote}
        setBirthNote={setBirthNote}
        deathNote={deathNote}
        setDeathType={setDeathType}
        setDeathCause={setDeathCause}
        setDeathNote={setDeathNote}
        lifespanText={lifespanText}
        errors={errors}
        markDirty={markDirty}
      />
    </FormGroup>
  )

  const biographyLocked = isEditMode && biographyHasMarkup(biography)
  const biographyGroup = (
    <FormGroup id="person-form-group-biography" data-form-section="biography">
      <FormGroupTitle>
        <FormGroupIcon $tone="#0d9488" aria-hidden="true">
          <LuScrollText />
        </FormGroupIcon>
        약력
        {biography.trim() && !biographyLocked && (
          <FormGroupSummaryBadge aria-live="polite">
            {biography.trim().length.toLocaleString()}자
          </FormGroupSummaryBadge>
        )}
      </FormGroupTitle>
      <FormRows>
        <FieldRow>
          <FieldLabel htmlFor={fid('biography')}>인물 요약</FieldLabel>
          <FieldControl>
            {biographyLocked ? (
              <BiographyLockedNote>
                서식이 있는 약력이라 여기서는 고칠 수 없습니다. 인물 상세의
                전기에서 편집하세요.
              </BiographyLockedNote>
            ) : (
              <BiographyArea
                id={fid('biography')}
                value={biography}
                onChange={(event) => {
                  setBiography(event.target.value)
                  markDirty()
                }}
                placeholder="누구이며 왜 중요한지 — 출신·지위, 핵심 행적(연도), 역사적 의의. AI 초안을 쓰면 채워집니다."
                rows={4}
              />
            )}
          </FieldControl>
        </FieldRow>
      </FormRows>
    </FormGroup>
  )

  const affiliationGroup = (
    <FormGroup
      id="person-form-group-affiliation"
      data-form-section="affiliation"
    >
      <FormGroupTitle>
        <FormGroupIcon $tone="#0284c7" aria-hidden="true">
          <LuLandmark />
        </FormGroupIcon>
        소속
        {affiliationSummaryBadge && (
          <FormGroupSummaryBadge aria-live="polite">
            {affiliationSummaryBadge}
          </FormGroupSummaryBadge>
        )}
      </FormGroupTitle>
      <AffiliationSection
        dynastyOptions={dynastySelectOptions}
        religionOptions={religionSelectOptions}
        dynastyValue={dynastyId}
        religionValue={religionId}
        onDynastyChange={setDynastyId}
        dynastySuggestion={dynastySuggestion}
        onCreateDynasty={handleCreateDynasty}
        onReligionChange={setReligionId}
        markDirty={markDirty}
      />
      {aiFoundDynastyName && (
        <AiFoundDynasty
          name={aiFoundDynastyName}
          busy={quickCreatingKey === 'dynasty'}
          onCreate={() => {
            void handleQuickCreateUnmatchedDynasty(aiFoundDynastyName)
          }}
          onDismiss={() =>
            setAiUnmatchedHints((prev) => ({ ...prev, dynastyName: null }))
          }
        />
      )}
      <CountryAffiliationsSection
        fid={fid}
        rows={countryAffiliations}
        setRows={setCountryAffiliations}
        modernCountries={modernCountries}
        historicalCountries={historicalCountries}
        lifespanHint={lifespanHint}
        primaryCountryValue={nationalityValue}
        onDateModalOpenChange={setAffDateModalOpen}
        markDirty={markDirty}
      />
    </FormGroup>
  )

  const familyGroup = (
    <FormGroup id="person-form-group-family" data-form-section="family">
      <FormGroupTitle>
        <FormGroupIcon $tone="#e11d48" aria-hidden="true">
          <LuUsers />
        </FormGroupIcon>
        가족 관계
        {familySummaryBadge && (
          <FormGroupSummaryBadge aria-live="polite">
            {familySummaryBadge}
          </FormGroupSummaryBadge>
        )}
      </FormGroupTitle>
      {aiFoundParents.length > 0 && (
        <AiFoundParents
          items={aiFoundParents}
          loadDraft={loadAiParentDraft}
          creatingSlot={
            quickCreatingKey === 'father' || quickCreatingKey === 'mother'
              ? quickCreatingKey
              : null
          }
          onCreate={(item, draft) => {
            void handleQuickCreateParent(item.slot, item.name, draft)
          }}
          onSkip={(slot) =>
            setAiUnmatchedHints((prev) => ({
              ...prev,
              ...(slot === 'father'
                ? { fatherName: null }
                : { motherName: null }),
            }))
          }
          onDismiss={() =>
            setAiUnmatchedHints((prev) => ({
              ...prev,
              fatherName: null,
              motherName: null,
            }))
          }
        />
      )}
      <FamilySection
        fid={fid}
        fatherId={fatherId}
        motherId={motherId}
        adoptiveFatherId={adoptiveFatherId}
        adoptiveMotherId={adoptiveMotherId}
        illegitimate={illegitimate}
        birthOrder={birthOrder}
        genderBirthOrder={genderBirthOrder}
        spouseRows={spouseRows}
        setFatherId={setFatherId}
        setMotherId={setMotherId}
        setAdoptiveFatherId={setAdoptiveFatherId}
        setAdoptiveMotherId={setAdoptiveMotherId}
        setIllegitimate={setIllegitimate}
        setBirthOrder={setBirthOrder}
        setGenderBirthOrder={setGenderBirthOrder}
        setSpouseRows={setSpouseRows}
        showFatherModal={showFatherModal}
        showMotherModal={showMotherModal}
        showAdoptiveFatherModal={showAdoptiveFatherModal}
        showAdoptiveMotherModal={showAdoptiveMotherModal}
        showSpouseModal={showSpouseModal}
        setShowFatherModal={setShowFatherModal}
        setShowMotherModal={setShowMotherModal}
        setShowAdoptiveFatherModal={setShowAdoptiveFatherModal}
        setShowAdoptiveMotherModal={setShowAdoptiveMotherModal}
        setShowSpouseModal={setShowSpouseModal}
        knownPersons={knownPersons}
        persons={persons}
        setPersons={setPersons}
        recentCandidates={recentCandidates}
        editPersonId={editPersonId}
        countryId={countryId}
        historicalCountryId={historicalCountryId}
        initialAncestorIds={editFamilyCache.ancestorIds}
        initialDescendantIds={editFamilyCache.descendantIds}
        initialSiblingIds={editFamilyCache.siblingIds}
        subjectBirthAnchor={familyBirthAnchor}
        markDirty={markDirty}
        onDateModalOpenChange={setSpouseDateModalOpen}
      />
    </FormGroup>
  )

  // ─── Render ────────────────────────────────────────────────────────────────
  return (
    <PersonFormLayoutWrap ref={layoutRef}>
      {pendingDraftSavedAt && (
        <DraftBanner role="status">
          <DraftBannerIcon aria-hidden="true">
            <FiRotateCcw size={14} strokeWidth={2.2} />
          </DraftBannerIcon>
          <DraftBannerText>
            <strong>임시 저장된 내용</strong>
            <span>· {formatRelativeTime(pendingDraftSavedAt)}</span>
          </DraftBannerText>
          <DraftBannerActions>
            <DraftDiscardBtn type="button" onClick={dismissDraft}>
              버리기
            </DraftDiscardBtn>
            <DraftRestoreBtn type="button" onClick={() => restoreDraft()}>
              복원
            </DraftRestoreBtn>
          </DraftBannerActions>
        </DraftBanner>
      )}
      {aiPanelOpen && (
        <AiFormAssistPanel
          isOpen={aiPanelOpen}
          loading={aiLoading}
          title="AI 인물 초안 도우미"
          subtitle="인물 이름이나 약력 원문을 넣으면 생몰년·국적·가문·별칭·출생/사망지·가족·전기까지 정본과 대조해 채웁니다."
          placeholder="인물 이름(예: 이순신, 나폴레옹 보나파르트, 마리 퀴리, 라코치 죄르지 1세)이나 약력·백과·사료 원문을 붙여넣으세요..."
          examples={[
            {
              label: '펠리페 4세',
              value: '펠리페 4세',
            },
            {
              label: '충무공 이순신',
              value:
                '1545년 한성부 건천동에서 태어나 임진왜란 중 한산도 대첩·명량 해전을 승리로 이끌고 1598년 노량 해전에서 전사한 조선의 무신 이순신(자 여해, 시호 충무)',
            },
            {
              label: '카라 무스타파 파샤',
              value: '메르지폰루 카라 무스타파 파샤',
            },
            {
              label: '나폴레옹 보나파르트',
              value:
                '1769년 코르시카 아작시오 출생, 프랑스 대혁명기 장군을 거쳐 프랑스 제1제국 황제에 즉위하고 1821년 세인트헬레나에서 사망한 나폴레옹 보나파르트',
            },
            {
              label: '세종 (이도)',
              value:
                '조선 제4대 국왕 세종(이도, 1397~1450). 태종과 원경왕후의 셋째 아들로 태어나 훈민정음을 창제하고 헌릉에 안장됨',
            },
          ]}
          initialSeedText={namePreview.trim() || name.trim()}
          overwriteExisting={aiOverwrite}
          onOverwriteChange={setAiOverwrite}
          onRun={(promptText, modelId) => {
            void runPersonAiAssist(promptText, modelId)
          }}
          onClose={() => setAiPanelOpen(false)}
          lastSummaryNote={aiLastSummary}
          errorMessage={aiErrorMessage}
          diagnosticNotes={aiDiagnostics}
          onUndo={aiUndoSnapshot ? handleUndoAiAssist : undefined}
        />
      )}
      {!aiPanelOpen && aiLastSummary && (
        <AiDraftSummaryLine
          summaryNote={aiLastSummary}
          items={[
            {
              key: 'dynasty',
              label: '미등록 가문',
              count: aiFoundDynastyName ? 1 : 0,
              onJump: () => jumpToAiFound('ai-found-dynasty'),
            },
            {
              key: 'parents',
              label: '미등록 부모',
              count: aiFoundParents.length,
              onJump: () => jumpToAiFound('ai-found-parents'),
            },
          ]}
          laterNote={(() => {
            const tenureCount = aiTenureSuggestionsRef.current.length
            const relationshipCount =
              aiRelationshipSuggestionsRef.current.length
            if (editPersonId || (tenureCount === 0 && relationshipCount === 0))
              return null
            return `저장 뒤 확인: ${[
              tenureCount > 0 ? `재위·재임 ${tenureCount}` : null,
              relationshipCount > 0 ? `인간관계 ${relationshipCount}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}`
          })()}
          onUndo={aiUndoSnapshot ? handleUndoAiAssist : undefined}
          onReopen={() => setAiPanelOpen(true)}
          onDismiss={() => setAiLastSummary(null)}
        />
      )}
      {errors._form && (
        <TopAlert role="alert" $tone="error">
          <FiAlertCircle size={16} />
          <span>{errors._form}</span>
          {showConflictReload && (
            <ConflictReloadBtn
              type="button"
              onClick={handleReloadAfterConflict}
              disabled={isSubmitting || isLoadingEdit}
            >
              최신 내용 불러오기
            </ConflictReloadBtn>
          )}
        </TopAlert>
      )}
      {loadFailed && (
        <NotFoundPanel role="alert">
          <NotFoundIcon>
            <FiAlertTriangle size={28} />
          </NotFoundIcon>
          <NotFoundTitle>인물을 불러오지 못했습니다</NotFoundTitle>
          <NotFoundDesc>
            요청한 인물이 삭제되었거나 권한이 없을 수 있습니다. 잠시 후 다시
            시도하거나 목록으로 돌아가 주세요.
          </NotFoundDesc>
          <SubmitButton type="button" onClick={onCancel}>
            목록으로
          </SubmitButton>
        </NotFoundPanel>
      )}
      <form
        ref={formRef}
        id="person-register-form"
        noValidate
        onSubmit={handleSubmit}
        onKeyDown={handleFormKeyDown}
        onChange={markDirty}
        onInput={markDirty}
        hidden={loadFailed}
      >
        <LoadingHost>
          {/* 사건 등록 모달과 같은 로딩 — 폼은 마운트해 둔 채 가리고 가운데 도는 링 */}
          {isLoadingEdit && <KitFormLoading label="인물 정보를 불러오는 중" />}
          <FormSectionInner
            aria-busy={isLoadingEdit}
            style={isLoadingEdit ? { display: 'none' } : undefined}
          >
            {wizardStep ? (
              // 단계형 — 묶음을 늘 같은 자리에 마운트해 두고 단계 밖 묶음만 숨긴다
              // (자리를 옮기면 React가 다시 마운트해 묶음 안의 검색어·펼침 상태가 사라진다).
              // 한 단계 = 한 열·한 주제 — 좌우 2단 분할은 걷었다(2026-12-30).
              <>
                <div hidden={wizardStep !== 1}>
                  {basicGroup}
                  <NameAndBiographyGroups hidden={basicOnly}>
                    {nameDetailGroup}
                    {biographyGroup}
                  </NameAndBiographyGroups>
                </div>
                <div hidden={wizardStep !== 2}>{lifeGroup}</div>
                <div hidden={wizardStep !== 3}>{affiliationGroup}</div>
                <div hidden={wizardStep !== 4}>{familyGroup}</div>
              </>
            ) : layoutMode === 'split' ? (
              <SplitColumnsGrid>
                <SplitColumnLeft id="person-form-split-left">
                  {basicGroup}
                  {nameDetailGroup}
                  {lifeGroup}
                  {biographyGroup}
                </SplitColumnLeft>
                <SplitColumnRight id="person-form-split-right">
                  {affiliationGroup}
                  {familyGroup}
                </SplitColumnRight>
              </SplitColumnsGrid>
            ) : (
              <>
                {basicGroup}
                {nameDetailGroup}
                {lifeGroup}
                {biographyGroup}
                {affiliationGroup}
                {familyGroup}
              </>
            )}
          </FormSectionInner>
        </LoadingHost>
      </form>

      {/*
       * 등록 성공 후 분기 — 호출부가 onViewDetail을 주면 3지("상세 보기"/"다른 인물 등록"/"닫기"),
       * 아니면 기존 2지("다른 인물 이어서 등록" vs "닫기").
       * 메시지는 현재 countryId 채움 여부에 따라 정확히 분기 — preserveCountryIdRef가
       * 다음 라운드에 country를 유지하지만 초기 등록부터 country가 비었으면 그대로 비어 시작.
       */}
      <ConfirmDialog
        isOpen={showRegisterAgainDialog}
        title="인물 등록 완료"
        message={(() => {
          const nameLabel = lastCreatedPerson
            ? `${getPersonDisplayName(lastCreatedPerson)}을(를) 등록했습니다. `
            : ''
          const countryPhrase =
            primaryCountryId && countryName ? `${countryName}에 ` : ''
          if (onViewDetail) {
            // 3지 분기라 "…할까요?" 예/아니오 문형 대신 선택지를 그대로 서술한다.
            return `${nameLabel}상세로 이동해 재위·경력 등 나머지 기록을 이어서 채우거나, ${countryPhrase}다른 인물을 계속 등록할 수 있습니다.`
          }
          return `${nameLabel}${countryPhrase}다른 인물도 이어서 등록할까요?`
        })()}
        confirmLabel={onViewDetail ? '상세 보기' : '다른 인물 등록'}
        altLabel={onViewDetail ? '다른 인물 등록' : undefined}
        onAlt={onViewDetail ? handleRegisterAnother : undefined}
        cancelLabel="닫기"
        // 초기 포커스는 ConfirmDialog 규약대로 '닫기' — 주 액션 '상세 보기'는 페이지 이탈이라
        // 반사적 Enter로 연속 등록 흐름이 끊기지 않게 한다(이동은 명시적 클릭/Tab으로만).
        onConfirm={
          onViewDetail ? handleViewCreatedDetail : handleRegisterAnother
        }
        onCancel={handleClosePostSuccess}
      />

      {showBirthDateModal && (
        <DatePickerModal
          isOpen={showBirthDateModal}
          onClose={() => setShowBirthDateModal(false)}
          onSelect={handleBirthDateSelect}
          initialDate={buildInitialDate(
            birthEra,
            birthYear,
            birthMonth,
            birthDay,
          )}
          title="출생일 선택"
          /* 사건 등록 폼처럼 칸 바로 아래 드롭다운(모달이 폼을 가리지 않게) */
          anchorEl={document.getElementById(fid('birth-date'))}
        />
      )}
      {showDeathDateModal && (
        <DatePickerModal
          isOpen={showDeathDateModal}
          onClose={() => setShowDeathDateModal(false)}
          onSelect={handleDeathDateSelect}
          initialDate={buildInitialDate(
            deathEra,
            deathYear,
            deathMonth,
            deathDay,
          )}
          title="사망일 선택"
          anchorEl={document.getElementById(fid('death-date'))}
        />
      )}
    </PersonFormLayoutWrap>
  )
}
