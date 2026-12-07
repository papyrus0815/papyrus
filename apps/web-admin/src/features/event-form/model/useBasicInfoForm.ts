/**
 * Event Form Feature - Basic Info Form State
 * FSD: features/event-form/model
 */
import { useCallback, useState } from 'react'

import type { EventCountryParticipant } from '@/entities/event/model'
import type { EventDomainKey } from '@/entities/event/model/event-domain'
import { compareByDate, isoDaySpan, isoPeriodEnd } from '@/shared/lib/iso-date'

type DatePrecision = 'year' | 'month' | 'day'

/**
 * 폼 초기값 — `reset()`의 단일 출처.
 * 필드를 추가하면 여기와 `reset()` 양쪽에 반영해야 "계속 등록"에서 유령 값이 남지 않는다.
 */
export const BASIC_INFO_FORM_INITIAL = {
  title: '',
  subtitle: '',
  originalTitle: '',
  description: '',
  startDate: '',
  startTime: '',
  startDatePrecision: 'day' as DatePrecision,
  endDate: '',
  endTime: '',
  endDatePrecision: 'day' as DatePrecision,
  category: '' as EventDomainKey | '',
  thumbnail: '',
  thumbnailFile: null as File | null,
  location: '',
  locationLatitude: null as number | null,
  locationLongitude: null as number | null,
  locationNote: '',
  tags: [] as string[],
  keywords: [] as string[],
  /**
   * 참여국 — 현대·역사를 한 배열에. 주도국은 role='INITIATOR'이며, 예전의 별표
   * (primaryCountryId)는 역할에 흡수되어 개념이 사라졌다.
   */
  relatedCountries: [] as EventCountryParticipant[],
} as const

/** `reset()`에서 유지할 수 있는 필드 — 연속 등록 시 매번 다시 고르지 않게 한다. */
export interface BasicInfoResetOptions {
  keepCategory?: boolean
  keepRelatedCountries?: boolean
}

export interface BasicInfoInitialOverrides {
  category?: EventDomainKey | ''
  relatedCountries?: EventCountryParticipant[]
}

export const useBasicInfoForm = (overrides?: BasicInfoInitialOverrides) => {
  const initial = BASIC_INFO_FORM_INITIAL
  const [title, setTitle] = useState<string>(initial.title)
  const [subtitle, setSubtitle] = useState<string>(initial.subtitle)
  const [originalTitle, setOriginalTitle] = useState<string>(
    initial.originalTitle,
  )
  const [description, setDescription] = useState<string>(initial.description)
  const [startDate, setStartDate] = useState<string>(initial.startDate)
  const [startTime, setStartTime] = useState<string>(initial.startTime)
  const [startDatePrecision, setStartDatePrecision] = useState<DatePrecision>(
    initial.startDatePrecision,
  )
  const [endDate, setEndDate] = useState<string>(initial.endDate)
  const [endTime, setEndTime] = useState<string>(initial.endTime)
  const [endDatePrecision, setEndDatePrecision] = useState<DatePrecision>(
    initial.endDatePrecision,
  )
  const [category, setCategory] = useState<EventDomainKey | ''>(
    overrides?.category ?? initial.category,
  )
  const [thumbnail, setThumbnail] = useState<string>(initial.thumbnail)
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(
    initial.thumbnailFile,
  )
  // location: 사람이 읽는 위치 라벨(자유 텍스트 또는 DB 선택의 표시명) — DB Event.location 컬럼.
  const [location, setLocation] = useState<string>(initial.location)
  const [locationLatitude, setLocationLatitude] = useState<number | null>(
    initial.locationLatitude,
  )
  const [locationLongitude, setLocationLongitude] = useState<number | null>(
    initial.locationLongitude,
  )
  const [locationNote, setLocationNote] = useState<string>(initial.locationNote)
  const [tags, setTags] = useState<string[]>([...initial.tags])
  const [keywords, setKeywords] = useState<string[]>([...initial.keywords])
  const [relatedCountries, setRelatedCountries] = useState<
    EventCountryParticipant[]
  >(
    overrides?.relatedCountries
      ? [...overrides.relatedCountries]
      : [...initial.relatedCountries],
  )

  /**
   * 폼 초기화 — 모달의 "사건 계속 등록"처럼 언마운트 없이 다음 입력을 받을 때 사용.
   * 연속 등록은 보통 같은 카테고리·같은 국가 묶음이라 그 둘은 유지할 수 있게 열어둔다.
   */
  const reset = useCallback((options?: BasicInfoResetOptions) => {
    setTitle(initial.title)
    setSubtitle(initial.subtitle)
    setOriginalTitle(initial.originalTitle)
    setDescription(initial.description)
    setStartDate(initial.startDate)
    setStartTime(initial.startTime)
    setStartDatePrecision(initial.startDatePrecision)
    setEndDate(initial.endDate)
    setEndTime(initial.endTime)
    setEndDatePrecision(initial.endDatePrecision)
    setThumbnail(initial.thumbnail)
    setThumbnailFile(initial.thumbnailFile)
    setLocation(initial.location)
    setLocationLatitude(initial.locationLatitude)
    setLocationLongitude(initial.locationLongitude)
    setLocationNote(initial.locationNote)
    setTags([...initial.tags])
    setKeywords([...initial.keywords])
    if (!options?.keepCategory) setCategory(initial.category)
    if (!options?.keepRelatedCountries) {
      setRelatedCountries([...initial.relatedCountries])
    }
  }, [initial])

  const hasSameDayTimeInversion = (): boolean =>
    Boolean(
      startDate &&
        endDate &&
        startDatePrecision === 'day' &&
        endDatePrecision === 'day' &&
        startTime &&
        endTime &&
        compareByDate(startDate, endDate) === 0 &&
        startTime > endTime,
    )

  // 유효성 검증 — BC/고대 날짜는 네이티브 Date 비교 시 NaN이 되므로 iso-date 유틸 사용.
  const isValid = () => {
    const hasTitle = title.trim().length > 0
    const hasStartDate = startDate.length > 0
    const isDateValid =
      (!endDate ||
        !startDate ||
        compareByDate(startDate, isoPeriodEnd(endDate, endDatePrecision)) <= 0) &&
      !hasSameDayTimeInversion()
    return hasTitle && hasStartDate && isDateValid
  }

  // 날짜 에러 메시지
  const getDateError = (): string | null => {
    if (
      startDate &&
      endDate &&
      compareByDate(startDate, isoPeriodEnd(endDate, endDatePrecision)) > 0
    ) {
      return '종료일은 시작일보다 이후여야 합니다'
    }
    if (hasSameDayTimeInversion()) {
      return '종료 시각은 시작 시각보다 이후여야 합니다'
    }
    return null
  }

  // 날짜 차이 계산 (BC/고대 포함 TZ 안전)
  const calculateDaysDifference = (): number | null => {
    if (!startDate || !endDate) return null
    return isoDaySpan(startDate, endDate)
  }

  return {
    // 상태
    title,
    subtitle,
    originalTitle,
    description,
    startDate,
    startTime,
    startDatePrecision,
    endDate,
    endTime,
    endDatePrecision,
    category,
    thumbnail,
    thumbnailFile,
    location,
    locationLatitude,
    locationLongitude,
    locationNote,
    tags,
    keywords,
    relatedCountries,

    // 세터
    setTitle,
    setSubtitle,
    setOriginalTitle,
    setDescription,
    setStartDate,
    setStartTime,
    setStartDatePrecision,
    setEndDate,
    setEndTime,
    setEndDatePrecision,
    setCategory,
    setThumbnail,
    setThumbnailFile,
    setLocation,
    setLocationLatitude,
    setLocationLongitude,
    setLocationNote,
    setTags,
    setKeywords,
    setRelatedCountries,

    // 유틸리티
    isValid,
    getDateError,
    calculateDaysDifference,
    reset,
  }
}
