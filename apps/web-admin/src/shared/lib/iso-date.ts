/**
 * ISO 날짜 문자열을 *타임존 안전하게* 다루는 유틸.
 *
 * 사건 날짜는 서버에 UTC 자정 기준으로 저장된다(예: 7월 4일 → "2024-07-04T00:00:00.000Z").
 * 이걸 표시할 때 `new Date(iso).getDate()`처럼 네이티브 로컬 게터를 쓰면, UTC보다 서쪽
 * (음수 오프셋, 예: 미주) 타임존에서 그 시점이 아직 "7월 3일 저녁"이라 하루가 빠진다.
 * 그래서 문자열에서 연/월/일을 *직접* 뽑아 보는 사람 타임존과 무관하게 만든다
 * (백엔드 parseEventDate, ledger startYearOf 와 동일한 접근).
 */

export interface IsoDateParts {
  /** 부호 있는 연도 — BC는 음수 */
  year: number
  /** 1~12 */
  month: number
  /** 1~31 */
  day: number
  /** 0~23 */
  hour: number
  /** 0~59 */
  minute: number
}

/**
 * ISO(음수 BC 포함, 시간 부분 선택) 문자열 → 달력 구성요소. 파싱 불가면 null.
 * 표준 `±YYYY-MM-DD[THH:MM...]`는 문자열에서 직접 추출(타임존 무관),
 * 그 외 비표준 입력만 네이티브 폴백하되 UTC 게터로 읽어 최소한의 TZ 안전성은 유지.
 */
export function parseIsoDateParts(value?: string | null): IsoDateParts | null {
  if (!value) return null
  const neg = value.startsWith('-')
  const body = neg ? value.slice(1) : value
  const matched = body.match(/^(\d{1,6})-(\d{1,2})-(\d{1,2})(?:T(\d{2}):(\d{2}))?/)
  if (matched) {
    return {
      year: parseInt(matched[1], 10) * (neg ? -1 : 1),
      month: parseInt(matched[2], 10),
      day: parseInt(matched[3], 10),
      hour: matched[4] ? parseInt(matched[4], 10) : 0,
      minute: matched[5] ? parseInt(matched[5], 10) : 0,
    }
  }
  const parsedDate = new Date(value)
  if (Number.isNaN(parsedDate.getTime())) return null
  return {
    year: parsedDate.getUTCFullYear(),
    month: parsedDate.getUTCMonth() + 1,
    day: parsedDate.getUTCDate(),
    hour: parsedDate.getUTCHours(),
    minute: parsedDate.getUTCMinutes(),
  }
}

/**
 * 부호 있는 연도 → 세기 (BC는 *음수* 세기).
 * 양수: 1~100년 → 1세기, 101~200 → 2세기, 1900 → 19, 2000 → 20.
 * BC(음수·0): 1~100 BC → -1세기, 101~200 BC → -2세기 (연도 0은 천문학적으로 1 BC).
 *
 * 기존엔 `Math.ceil(year/100)`만 써서 (1) BC·연도0이 0/-0(falsy)이 돼 truthy 가드에
 * 누락되고 (2) 목록·대시보드의 `floor(year/100)+1`과 끝자리 00년에서 1세기 어긋났다.
 * 이 함수를 단일 출처로 모든 뷰가 공유한다.
 */
export function getCentury(year: number): number {
  if (year > 0) return Math.ceil(year / 100)
  return -Math.ceil(Math.abs(year) / 100) || -1
}

/** ISO 문자열 → 세기(BC 음수). 파싱 불가면 null. TZ 안전. */
export function getCenturyFromIso(value?: string | null): number | null {
  const parts = parseIsoDateParts(value)
  if (!parts) return null
  return getCentury(parts.year)
}

/** 부호 있는 연도 → 10년대(decade) 시작 연도. 예: 1995 → 1990, -44 → -50. */
export function getDecade(year: number): number {
  return Math.floor(year / 10) * 10
}

/**
 * 세기 → 부호 연도 범위. `getCentury`의 역함수 (같은 경계 규약: 16세기 = 1501~1600).
 * `toYear`는 배타(exclusive) — person-records compare API 계약과 동일.
 * BC: -1세기 = BC 1~100 = -100 ≤ y < 0 (연도 0은 존재하지 않지만 배타 상한으로는 유효).
 */
export function centuryYearRange(century: number): {
  fromYear: number
  toYear: number
} {
  if (century > 0) {
    return { fromYear: 100 * (century - 1) + 1, toYear: 100 * century + 1 }
  }
  return { fromYear: 100 * century, toYear: 100 * (century + 1) }
}

/** 세기(BC 음수) → 표시 라벨. 예: 16 → "16세기", -1 → "기원전 1세기". */
export function formatCenturyLabel(century: number): string {
  return century > 0 ? `${century}세기` : `기원전 ${-century}세기`
}

/**
 * 연도 라벨 — 음수(BC)를 '기원전 N년'으로. 세기 라벨·행 토큰과 표기를 통일한다.
 *
 * 목록의 연도 그룹 헤더가 이 함수를 거치지 않고 `${year}년`을 그대로 찍는 바람에,
 * BC 사건이 등록되면 '기원전 1세기' 헤더 아래 '-44년' 헤더가 붙고 그 밑 행은
 * '기원전 44'로 표기돼 한 화면에서 같은 사실을 세 가지로 말했다(검토 IA-3).
 * 스크린리더는 '마이너스 사십사 년'으로 읽는다.
 */
export function formatYearLabel(year: number): string {
  return year < 0 ? `기원전 ${-year}년` : `${year}년`
}

/**
 * 세기 이동 시 존재하지 않는 0세기를 건너뛴다 (-1세기 다음은 1세기).
 */
export function stepCentury(century: number, delta: 1 | -1): number {
  const next = century + delta
  return next === 0 ? next + delta : next
}

/**
 * ISO 문자열 → 시간순 정렬용 정수 키. BC(음수 연도)까지 안정 정렬.
 * 부호연도×10000 + 월×100 + 일. 파싱 불가면 null.
 *
 * 네이티브 `new Date(iso).getTime()`은 BC 형식(`-0044-..`)에서 부호 소실/오연도/NaN을
 * 내 정렬을 뒤섞었다. 정수 키 비교로 대체한다.
 */
export function dateSortKey(value?: string | null): number | null {
  const parts = parseIsoDateParts(value)
  if (!parts) return null
  return parts.year * 10000 + parts.month * 100 + parts.day
}

/**
 * 시간순 비교자(오름차순). 파싱 불가(미상)는 *항상 뒤로* 보낸다(방향 무관).
 * 내림차순이 필요하면 호출부에서 결과 부호를 뒤집되, 미상은 별도로 뒤에 두는 게 보통이라
 * 방향까지 고려하려면 `compareByDate(a, b, dir)`를 쓰라.
 */
export function compareByDate(
  aIso?: string | null,
  bIso?: string | null,
  direction: 'asc' | 'desc' = 'asc',
): number {
  const leftKey = dateSortKey(aIso)
  const rightKey = dateSortKey(bIso)
  if (leftKey === null && rightKey === null) return 0
  if (leftKey === null) return 1 // 미상은 항상 뒤
  if (rightKey === null) return -1
  const cmp = leftKey - rightKey
  return direction === 'asc' ? cmp : -cmp
}

/**
 * 정밀도만큼만 아는 날짜의 **기간 끝** — 비교·상한용.
 *
 * 연도만 아는 날짜는 '1953-01-01'처럼 모르는 월·일을 1로 채워 저장한다. 그 값을 그대로
 * 상한으로 쓰면 '1953년 5월 시작 ~ 1953년 끝'이 '종료가 시작보다 이르다'로 막힌다.
 * year → 그해 12월 31일, month → 그달 말일, day(또는 미지정) → 입력 그대로. BC 부호 유지.
 */
export function isoPeriodEnd(
  value: string,
  precision?: string | null,
): string {
  if (precision !== 'year' && precision !== 'month') return value
  const parts = parseIsoDateParts(value)
  if (!parts) return value
  const sign = parts.year < 0 ? '-' : ''
  const yearText = String(Math.abs(parts.year)).padStart(4, '0')
  if (precision === 'year') return `${sign}${yearText}-12-31`
  // 말일 — setUTCFullYear는 연도를 곧이곧대로 잡아 고대·BC에서도 2자리 연도 함정이 없다
  const probe = new Date(0)
  probe.setUTCFullYear(parts.year, parts.month, 0)
  const lastDay = probe.getUTCDate()
  return `${sign}${yearText}-${String(parts.month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
}

/** start~end ISO의 연 단위 기간. end 없거나 어느 쪽이든 파싱 불가면 0. BC 지원. */
export function isoYearSpan(
  start?: string | null,
  end?: string | null,
): number {
  const startParts = parseIsoDateParts(start)
  const endParts = parseIsoDateParts(end)
  if (!startParts || !endParts) return 0
  return endParts.year - startParts.year
}

/**
 * start~end ISO의 일(day) 단위 기간(절댓값). end 없거나 어느 쪽이든 파싱 불가면 null.
 * 부호 연도를 그대로 `setUTCFullYear`에 넣어 프롤렙틱 그레고리력으로 계산한다 —
 * 양 끝점을 동일하게 해석하므로 BC·고대 연도에서도 차이는 정확하다(isoYearSpan과 동일 규약).
 *
 * 네이티브 `new Date('-0220-01-01')`은 4자리 음수 연도를 Invalid Date(NaN)로 만들어
 * 일수 계산을 깨뜨리므로 직접 구성한다.
 */
export function isoDaySpan(
  start?: string | null,
  end?: string | null,
): number | null {
  const startParts = parseIsoDateParts(start)
  const endParts = parseIsoDateParts(end)
  if (!startParts || !endParts) return null
  const toUtcMs = (parts: IsoDateParts): number => {
    const date = new Date(0)
    date.setUTCFullYear(parts.year, parts.month - 1, parts.day)
    date.setUTCHours(0, 0, 0, 0)
    return date.getTime()
  }
  return Math.ceil(
    Math.abs(toUtcMs(endParts) - toUtcMs(startParts)) / 86_400_000,
  )
}

/** ISO 문자열 → "YYYY-MM-DD"(BC는 "-YYYY-MM-DD"). 파싱 불가면 ''. 타임존 무관. */
export function isoToDateInput(value?: string | null): string {
  const parts = parseIsoDateParts(value)
  if (!parts) return ''
  const sign = parts.year < 0 ? '-' : ''
  const yyyy = String(Math.abs(parts.year)).padStart(4, '0')
  const mm = String(parts.month).padStart(2, '0')
  const dd = String(parts.day).padStart(2, '0')
  return `${sign}${yyyy}-${mm}-${dd}`
}

/**
 * 구조화 날짜(era + 크기값 연/월/일) → "YYYY-MM-DD"(BC는 "-YYYY-MM-DD"). 연도 없으면 null.
 * 연보·국가 소속처럼 서버가 구조화 칸을 진실로 두는 기록을 폼 날짜 칸 값으로 바꿀 때.
 */
export function signedDateFromParts(
  era: string | null | undefined,
  year: number | null | undefined,
  month?: number | null,
  day?: number | null,
): string | null {
  if (year == null) return null
  const pad = (value: number, width: number) => String(value).padStart(width, '0')
  return `${era === 'BC' ? '-' : ''}${pad(year, 4)}-${pad(month ?? 1, 2)}-${pad(day ?? 1, 2)}`
}

/** ISO 문자열 → "HH:MM". 자정(00:00)이면 ''(시간 미입력 취급). 타임존 무관. */
export function isoToTimeInput(value?: string | null): string {
  const parts = parseIsoDateParts(value)
  if (!parts) return ''
  if (parts.hour === 0 && parts.minute === 0) return ''
  return `${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`
}

/**
 * 날짜 + 정밀도 → 정밀도만큼 자른 값('1851' · '1851-03' · '1851-03-09'). 빈 값은 null.
 * 서버가 입력 모양에서 정밀도를 파생하는 API(기업 설립·해산일)에 보낼 때 쓴다.
 */
export function toPartialDateString(
  value?: string | null,
  precision?: string | null,
): string | null {
  if (!value) return null
  const ymd = isoToDateInput(value)
  if (!ymd) return value
  if (precision === 'year') return ymd.slice(0, ymd.length - 6)
  if (precision === 'month') return ymd.slice(0, ymd.length - 3)
  return ymd
}

/**
 * 단일 날짜를 정밀도에 맞게 포맷 (년만 알 때, 년·월만 알 때 등).
 * BC/연도0/끝자리 정합은 parseIsoDateParts에 위임 — 네이티브 Date 파싱 금지.
 *
 * (이전엔 pages/events/utils에 있던 것을 공용 inline-edit/날짜표시가 함께 쓰도록
 *  단일 출처를 여기로 옮김. events.utils는 이 함수를 re-export.)
 */
export function formatDateWithPrecision(
  dateStr: string,
  precision?: string | null,
): string {
  const parts = parseIsoDateParts(dateStr)
  if (!parts) return dateStr
  const { year, month, day, hour, minute } = parts
  // BC(음수 연도)는 '기원전 N년'으로 — parseIsoDateParts가 부호 연도를 돌려주므로 그대로
  // `${year}년`을 쓰면 '-44년'으로 표기된다(하위 사건 카드·타임라인 등 이 함수를 쓰는 모든 곳).
  // 단일 출처 보정이라 피커(candidateDateLabel)의 startYear 분기와 이중 접두 위험은 없다
  // (그쪽은 이 함수를 거치지 않고 별도 라벨을 만든다).
  const yearLabel = year < 0 ? `기원전 ${Math.abs(year)}년` : `${year}년`
  const prec = precision === 'year' || precision === 'month' ? precision : 'day'
  if (prec === 'year') return yearLabel
  if (prec === 'month') return `${yearLabel} ${month}월`
  const timeLabel =
    hour !== 0 || minute !== 0
      ? ` ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
      : ''
  return `${yearLabel} ${month}월 ${day}일${timeLabel}`
}

/**
 * 날짜 범위 포맷 (정밀도 지원: 년만/년·월/년·월·일).
 */
export function formatDateRange(
  start: string,
  end?: string,
  startPrecision?: string | null,
  endPrecision?: string | null,
): string {
  const startSentinel = isJanuaryFirstSentinel(start, startPrecision)
  const effectiveStartPrecision = startSentinel ? 'year' : startPrecision
  const startStr = formatDateWithPrecision(
    start,
    effectiveStartPrecision,
  )
  if (!end) return startStr
  const effectiveEndPrecision = isYearEndSentinel(end, endPrecision, startSentinel)
    ? 'year'
    : endPrecision
  const endStr = formatDateWithPrecision(
    end,
    effectiveEndPrecision,
  )
  /* 하루짜리 사건은 **한 번만** 쓴다. 종료일을 시작일과 같게 저장하는 게 기본값이라
     실데이터의 63%(57/91)가 여기 걸렸고, 그 지면들은 모두 '2025년 2월 4일 ~ 2025년
     2월 4일'처럼 같은 날짜를 두 번 찍고 있었다.
     문자열로 비교하는 건 **정밀도까지 같아야** 한 날로 볼 수 있기 때문이다 — 시작이
     '2025년 2월'(월 정밀도)이고 끝이 '2025년 2월 4일'이면 서로 다른 정보라 범위로 남긴다. */
  if (startStr === endStr) return startStr

  const startParts = parseIsoDateParts(start)
  const endParts = parseIsoDateParts(end)
  const isStartDay =
    effectiveStartPrecision !== 'year' && effectiveStartPrecision !== 'month'
  const isEndDay =
    effectiveEndPrecision !== 'year' && effectiveEndPrecision !== 'month'
  if (
    startParts &&
    endParts &&
    isStartDay &&
    isEndDay &&
    startParts.year === endParts.year &&
    startParts.month === endParts.month &&
    startParts.day === endParts.day
  ) {
    // 같은 날인데 시작 시각만 등록되고 종료 시각이 미입력(00:00)이면 시작 시각만 한 번 표시
    if (endParts.hour === 0 && endParts.minute === 0) {
      return startStr
    }
    // 같은 날이고 시작·종료 시각이 모두 있으면 날짜를 반복하지 않고 시각만 잇는다
    if (startParts.hour !== 0 || startParts.minute !== 0) {
      const endTimeLabel = `${String(endParts.hour).padStart(2, '0')}:${String(endParts.minute).padStart(2, '0')}`
      return `${startStr} ~ ${endTimeLabel}`
    }
  }
  return `${startStr} ~ ${endStr}`
}

/**
 * 정밀도를 모르는(NULL) 1월 1일은 **날짜가 아니라 '연도만 안다'는 자리 표시**로 본다.
 *
 * 근거는 데이터다 — 사건 362건 중 267건이 정밀도 NULL이고, 그중 1월 1일로 들어온 32건은
 * '톨비악 전투(496)'처럼 연 단위로만 아는 사건이다. 그대로 찍으면 '496년 1월 1일'이라는
 * 없는 사실을 말한다. 목록(event-list-item `rowShowsFullDate`)·사이드바
 * (`isJanuaryFirstSentinel`)가 이미 같은 판정을 하고 있어, 상세가 혼자 일자를 말하면
 * 두 지면이 같은 사건을 두고 다르게 말하게 된다.
 *
 * ⚠️ 정밀도를 **명시적으로 'day'**라고 저장한 1월 1일(예: 1996-01-01 금융소득종합과세
 *    시행)은 건드리지 않는다 — NULL일 때만 추정한다.
 */
function isJanuaryFirstSentinel(
  value: string,
  precision?: string | null,
): boolean {
  if (precision) return false
  const parts = parseIsoDateParts(value)
  return Boolean(parts && parts.month === 1 && parts.day === 1)
}

/**
 * 끝 날짜의 짝 — 시작이 연 자리 표시였다면 정밀도 NULL인 끝의 1월 1일·12월 31일도
 * 연도만 아는 값이다('1002-01-01 ~ 1018-12-31' → '1002년 ~ 1018년').
 * 시작이 진짜 날짜인데 끝만 12월 31일이면 실제 날짜일 수 있어 그대로 둔다.
 */
function isYearEndSentinel(
  value: string,
  precision: string | null | undefined,
  startSentinel: boolean,
): boolean {
  if (precision) return false
  const parts = parseIsoDateParts(value)
  if (!parts) return false
  if (parts.month === 1 && parts.day === 1) return true
  return startSentinel && parts.month === 12 && parts.day === 31
}

/**
 * 실효 정밀도 — 정밀도 NULL인 1월 1일(·짝이 되는 12월 31일) 자리 표시를 'year'로 읽는다.
 * `formatDateRange`와 **같은 판정**이라, 날짜를 직접 축에 놓는 지면(조망 간트 등)이 이 값을 쓰면
 * '974.1.1 ~ 974.12.31'처럼 아는 것보다 정확한 척하는 표기가 사라진다.
 */
export function effectiveRangePrecision(
  start: string | null | undefined,
  end: string | null | undefined,
  startPrecision?: string | null,
  endPrecision?: string | null,
): { startPrecision: string | null; endPrecision: string | null } {
  const startSentinel = Boolean(start) && isJanuaryFirstSentinel(start as string, startPrecision)
  const endSentinel =
    Boolean(end) && isYearEndSentinel(end as string, endPrecision, startSentinel)
  return {
    startPrecision: startSentinel ? 'year' : (startPrecision ?? null),
    endPrecision: endSentinel ? 'year' : (endPrecision ?? null),
  }
}
