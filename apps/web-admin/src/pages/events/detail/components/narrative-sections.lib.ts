/**
 * 배경·전개·여파 번호 단락의 **순수 로직** — 분류·직렬화·서버 동기화.
 *
 * UI(narrative-sections.tsx)와 분리한 이유: 조판 파일은 rich-text 에디터까지 끌고 와
 * 단위 테스트에서 로드할 수 없다(detail-network.lib.ts와 같은 분리).
 */

/**
 * eventSections 한 배열 안에서 배경/전개/여파를 가르는 sectionType 태그.
 * 전개는 레거시 값이 'content'·'process'·'narrative'·null로 섞여 있어 *배경도 여파도
 * 아닌 것* 전부를 전개로 본다(새로 만드는 전개 단락만 'narrative'로 기록).
 *
 * ⚠️ 여파('aftermath')를 따로 가르지 않던 시절엔 시드가 쓴 여파 장(章) 90개(60사건)가
 * 전개 번호 단락 사이에 섞여 그려졌다 — 여파 섹션에는 요약(event.aftermath)만 나왔다.
 */
export const BACKGROUND_TYPE = 'background'
export const NARRATIVE_TYPE = 'narrative'
export const AFTERMATH_TYPE = 'aftermath'

export type SectionKind = 'background' | 'narrative' | 'aftermath'

export const sectionKindOf = (sectionType?: string | null): SectionKind =>
  sectionType === BACKGROUND_TYPE
    ? 'background'
    : sectionType === AFTERMATH_TYPE
      ? 'aftermath'
      : 'narrative'

export const isBackgroundSection = (sectionType?: string | null) =>
  sectionKindOf(sectionType) === 'background'

export interface SectionRow {
  /** 클라이언트 임시 키 — React 리스트 식별·child 컴포넌트 인스턴스 보존용. */
  key: string
  /**
   * 마지막으로 매핑된 서버 row id(있다면). 서버 저장이 id 자연키 머지로 바뀌어(D2) 이 id를
   * 다시 보내면 **같은 단락이 고쳐지고 id가 유지된다** — 단락이 가리키는 하위 사건이 살아남는다.
   */
  serverId?: string
  title: string
  content: string
  sectionType?: string
  /** 이 단락이 서술하는 하위 사건(D2). undefined=모름(보내지 않아 서버 값 유지) */
  subjectEventId?: string | null
  /**
   * DetailNarrative 내부 인라인 편집으로 방금 고쳐 아직 서버 정본 응답이 따라잡기 전인 행인지 표시.
   * 외부(AI 일괄 작성 패널·되돌리기 등)에서 캐시/서버 `eventSections`가 통째로 갱신된 경우에는
   * `false`/`undefined`이므로 옛 `prev`가 새 AI 단락을 덮어쓰지 않고 즉시 화면에 반영된다.
   */
  pendingCommit?: boolean
}

/** 낙관적 업데이트용 임시 단락 ID 접두사 — 서버 `EventSectionService.sync`에는 절대 `id`로 보내지 않는다. */
export const OPTIMISTIC_SECTION_ID_PREFIX = 'opt-sec-'

export function isOptimisticSectionId(sectionId?: string | null): boolean {
  return Boolean(sectionId?.startsWith(OPTIMISTIC_SECTION_ID_PREFIX))
}

/** 서버에 아직 저장된 적 없고 제목·본문도 모두 비어 있는 로컬 자리표시 단락인지 판정 */
export function isBlankUncommittedRow(row: SectionRow): boolean {
  return (
    (!row.serverId || isOptimisticSectionId(row.serverId)) &&
    !row.title.trim() &&
    plainTextLength(row.content) === 0
  )
}

/** 단락 묶음 안에 실제 제목이나 본문이 적힌 단락이 하나라도 있는지 판정 */
export function hasNonEmptySectionRows(rows: ReadonlyArray<SectionRow>): boolean {
  return rows.some(
    (rowItem) => Boolean(rowItem.title.trim() || plainTextLength(rowItem.content) > 0),
  )
}

/**
 * server 응답과 로컬 rows를 매핑한다. 핵심 목표는 **child 컴포넌트 키 보존**
 * — InlineText/InlineRichText는 자체 draft state를 들고 있어 key가 바뀌면 input이
 * unmount/remount되며 IME·커서·미저장 입력이 끊어진다.
 *
 * 매핑 전략(우선순위 순):
 *  1) **길이가 같을 때**: positional join. server[i] ↔ prev[i] 키 그대로 가져가고
 *     content/title은 *prev가 server보다 새로우면 prev 우선* — 즉, 사용자가 막 친
 *     값이 in-flight 응답(이전 상태 반영)으로 덮이지 않도록 한다. 동일성은
 *     "serverId가 같거나 prev의 serverId가 없으면 prev가 더 최신"으로 판정.
 *  2) **길이가 다를 때**: content-aware fallback. 동일한 (title, content, sectionType)
 *     이 있으면 키 보존. 아니면 새 row.
 *  3) 매칭 못한 prev row(아직 commit 안 된 빈 tail 등)는 끝에 append — 사용자 입력
 *     손실 방지.
 */
export function syncRowsWithServer(
  prev: SectionRow[],
  server: Array<{
    id: string
    title?: string | null
    content?: string | null
    sectionType?: string | null
    subjectEventId?: string | null
  }>,
  nextKey: () => string,
): SectionRow[] {
  const resolveServerId = (rawId?: string | null): string | undefined =>
    rawId && !isOptimisticSectionId(rawId) ? rawId : undefined

  // (1) 같은 길이 — positional join (키 보존 + 로컬 인플라이트 편집 보호).
  if (prev.length === server.length) {
    return server.map((section, index) => {
      const prevRow = prev[index]
      const realServerId = resolveServerId(section.id)
      const serverTitle = section.title ?? ''
      const serverContent = section.content ?? ''
      const serverType = section.sectionType ?? undefined
      const contentMatches =
        prevRow.title === serverTitle &&
        prevRow.content === serverContent &&
        (prevRow.sectionType ?? undefined) === serverType

      // 빈 로컬 자리표시 단락은 서버/낙관 단락이 들어오면 절대 덮어쓰지 않고 새 내용을 채택한다.
      const prevIsAhead =
        !isBlankUncommittedRow(prevRow) &&
        Boolean(prevRow.pendingCommit) &&
        !contentMatches

      if (prevIsAhead) {
        return {
          ...prevRow,
          ...(realServerId ? { serverId: realServerId } : {}),
          subjectEventId: section.subjectEventId ?? null,
        }
      }
      // server/낙관 캐시 값 채택 — 키 보존 및 pendingCommit 해제.
      return {
        key: prevRow.key,
        serverId: realServerId ?? prevRow.serverId,
        title: serverTitle,
        content: serverContent,
        sectionType: serverType,
        subjectEventId: section.subjectEventId ?? null,
        pendingCommit: false,
      }
    })
  }

  // (2) 길이 불일치 — serverId 자연키 우선 매칭 후 내용 매칭.
  const prevUsed = new Array<boolean>(prev.length).fill(false)
  const next: SectionRow[] = []
  let unmatchedServerCount = 0

  for (const section of server) {
    const realServerId = resolveServerId(section.id)
    const serverTitle = section.title ?? ''
    const serverContent = section.content ?? ''
    const serverType = section.sectionType ?? undefined

    let matchedIdx =
      realServerId !== undefined
        ? prev.findIndex(
            (rowItem, index) => !prevUsed[index] && rowItem.serverId === realServerId,
          )
        : -1
    if (matchedIdx < 0) {
      for (let index = 0; index < prev.length; index++) {
        if (prevUsed[index]) continue
        const rowItem = prev[index]
        if (
          rowItem.title === serverTitle &&
          rowItem.content === serverContent &&
          (rowItem.sectionType ?? undefined) === serverType
        ) {
          matchedIdx = index
          break
        }
      }
    }
    if (matchedIdx >= 0) {
      prevUsed[matchedIdx] = true
      const matchedPrev = prev[matchedIdx]
      const contentMatches =
        matchedPrev.title === serverTitle &&
        matchedPrev.content === serverContent &&
        (matchedPrev.sectionType ?? undefined) === serverType
      const keepLocalPending =
        !isBlankUncommittedRow(matchedPrev) &&
        Boolean(matchedPrev.pendingCommit) &&
        !contentMatches

      if (keepLocalPending) {
        next.push({
          ...matchedPrev,
          ...(realServerId ? { serverId: realServerId } : {}),
          subjectEventId: section.subjectEventId ?? null,
        })
      } else {
        next.push({
          key: matchedPrev.key,
          serverId: realServerId ?? matchedPrev.serverId,
          title: serverTitle,
          content: serverContent,
          sectionType: serverType,
          subjectEventId: section.subjectEventId ?? null,
          pendingCommit: false,
        })
      }
    } else {
      unmatchedServerCount += 1
      next.push({
        key: nextKey(),
        serverId: realServerId,
        title: serverTitle,
        content: serverContent,
        sectionType: serverType,
        subjectEventId: section.subjectEventId ?? null,
        pendingCommit: false,
      })
    }
  }

  for (let index = 0; index < prev.length; index++) {
    if (prevUsed[index]) continue
    const leftover = prev[index]
    // 이미 서버에 있던 단락(serverId 존재)이 새 서버 응답에서 빠졌다면 삭제·교체된 단락이므로 되살리지 않는다.
    if (leftover.serverId && !isOptimisticSectionId(leftover.serverId)) continue
    // 사용자가 '+ 단락 추가'로 열어 둔 미커밋 빈 줄은 배경 재조회(새 서버 단락 0개) 동안만 보존하고,
    // 외부 AI 반영 등으로 새 단락이 대거 들어온 경우(unmatchedServerCount > 0)에는 빈 자리표시 줄을 정리한다.
    if (isBlankUncommittedRow(leftover) && unmatchedServerCount > 0) continue
    next.push(leftover)
  }

  return next
}

/**
 * 배경·전개·여파 세 묶음을 **하나의 eventSections 배열**로 직렬화한다.
 *
 * 서버는 PUT마다 eventSections를 통째로 delete-and-recreate하므로, 한 묶음만 보내면
 * 나머지가 통째로 사라진다 — 어떤 변경이든 항상 세 묶음을 합쳐 보낸다.
 * order는 배경 → 전개 → 여파 순 통산이고, 이 순서가 다음 GET의 분리·정렬을 되돌린다.
 *
 * 빈 row(title·content 모두 비어 있음)는 제외 — 사용자가 "+추가"만 누르고 아직 채우지
 * 않은 로컬 row가 서버로 새지 않게 한다. 반대로 title이 비어 있어도 content가 있으면
 * 그대로 보낸다(빈 제목을 placeholder 문자열로 강제 치환하지 않는다).
 */
export function mergeSectionPayload(
  backgroundRows: SectionRow[],
  narrativeRows: SectionRow[],
  aftermathRows: SectionRow[],
): Array<{
  id?: string
  title: string
  content: string
  order: number
  sectionType: string
  subjectEventId?: string | null
}> {
  /* id를 실어 보내면 서버가 그 단락을 고친다(id 유지) — 낙관 임시 id(opt-sec-*)는 제외하고, 하위 사건 연결은 모를 때 싣지 않는다(3상) */
  const serialize = (rows: SectionRow[], fallbackType: string) =>
    rows
      .filter((row) => row.title.trim() || row.content.trim())
      .map((row) => ({
        ...(row.serverId && !isOptimisticSectionId(row.serverId)
          ? { id: row.serverId }
          : {}),
        title: row.title.trim(),
        content: row.content,
        sectionType: row.sectionType ?? fallbackType,
        ...(row.subjectEventId !== undefined ? { subjectEventId: row.subjectEventId } : {}),
      }))

  return [
    ...serialize(backgroundRows, BACKGROUND_TYPE),
    ...serialize(narrativeRows, NARRATIVE_TYPE),
    ...serialize(aftermathRows, AFTERMATH_TYPE),
  ].map((section, index) => ({ ...section, order: index }))
}


/**
 * 단락 제목 끝의 시기 '(1945-1950)'·'(1870년 12월)'을 떼어 타임라인 날짜 줄로 올린다.
 * 괄호가 **연도(숫자)로 시작할 때만** — '(First Dymitriad, 1604~1606년)'처럼 이름이 앞선 괄호는
 * 제목의 일부라 건드리지 않는다. 실측 648개 제목 중 45개가 이 꼴이다. 읽기 표시 전용(저장값 불변).
 */
const TITLE_PERIOD = /\s*\(\s*((?:서기|기원전|BC|AD|B\.C\.|A\.D\.)?\s*\d[^()]*)\)\s*$/

/**
 * 제목 **끝**의 줄표 뒤 날짜 — '휴전 — 2025-06-24'·'개전 – 1950년 6월 25일'·'철수 - 1953-07 ~ 1953-08'.
 * 이 꼴은 떼어지지 않아 제목에 ISO 날짜가 그대로 남고, 위 날짜 줄(본문 첫머리에서 뽑은 '6월 23일')과
 * 한 단락에 날짜가 두 번·두 꼴로 섰다. 줄표 앞뒤 공백이 있어야 한다 — 'F-15'·'1950-53' 같은 낱말은 건드리지 않는다.
 */
const TRAILING_DASH_PERIOD =
  /\s+[—–-]\s+((?:BC\s*|기원전\s*)?\d{3,4}(?:-\d{2}(?:-\d{2})?|년(?:\s*\d{1,2}월(?:\s*\d{1,2}일)?)?)(?:\s*[~–]\s*(?:\d{3,4}(?:-\d{2}(?:-\d{2})?|년)?\s*)?(?:\d{1,2}월\s*)?(?:\d{1,2}일)?)?)\s*$/

/**
 * 제목 **앞**의 날짜 — '1997년 7월 8일 NATO 초청'·'1872-10-14 개통식'·'1970년대: 투기꾼'.
 * 날짜 뒤에 공백이나 구분 기호가 와야 한다 — '1949년의 위기'처럼 낱말에 붙은 연도는 제목의 일부다.
 */
const LEADING_PERIOD =
  /^((?:(?:기원전|서기)\s*)?(?:\d{1,4}(?:~\d{1,4}년|년대|년(?:\s*\d{1,2}월(?:\s*\d{1,2}일)?)?(?:\([^)]*\))?(?:\s*[~–-]\s*(?:\d{1,4}년\s*)?(?:\d{1,2}월\s*)?(?:\d{1,2}일|\d{1,2}월|\d{1,4}년))?|[.-]\d{2}(?:[.-]\d{2})?)|\d{1,2}월(?:\s*\d{1,2}일)?(?:\s*[~–-]\s*(?:\d{1,2}월\s*)?\d{1,2}일)?))(?:\s*[:：—–-]\s*|\s+)(\S.+)$/

const BODY_LEAD_PERIOD =
  /^((?:(?:기원전|서기)\s*)?(?:\d{1,4}년(?:\s*\d{1,2}월(?:\s*\d{1,2}일)?)?|\d{1,2}월\s*\d{1,2}일))(?:\([^)]*\))?(?:에|에는|부터|경)?(?=\s|,)/

const HEADING_PATTERN = /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi

const headingText = (inner: string) =>
  inner
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\*/g, '')
    .replace(/\s+/g, ' ')
    .trim()

/** 단락 본문의 소제목 — 목차가 긴 단락 안까지 가리키게 한다. 빈 소제목은 번호를 받지 않는다 */
export function extractProseHeadings(
  html: string | null | undefined,
  anchorId: string,
): Array<{ id: string; label: string }> {
  const headings: Array<{ id: string; label: string }> = []
  for (const match of (html ?? '').matchAll(HEADING_PATTERN)) {
    const label = headingText(match[2])
    if (label) headings.push({ id: `${anchorId}-h${headings.length + 1}`, label })
  }
  return headings
}

/** 읽기 HTML의 소제목에 앵커를 단다(저장값 불변) — 번호는 extractProseHeadings와 같은 규칙 */
export function addHeadingAnchors(html: string, anchorId: string): string {
  let ordinal = 0
  return html.replace(HEADING_PATTERN, (whole, level: string, inner: string) => {
    if (!headingText(inner)) return whole
    ordinal += 1
    return `<h${level} id="${anchorId}-h${ordinal}">${inner}</h${level}>`
  })
}

export function splitTitlePeriod(title: string): { title: string; period: string | null } {
  const match = TITLE_PERIOD.exec(title)
  if (match && match.index !== 0) return { title: title.slice(0, match.index), period: match[1].trim() }
  const dashed = TRAILING_DASH_PERIOD.exec(title)
  if (dashed && dashed.index > 0) return { title: title.slice(0, dashed.index), period: dashed[1].trim() }
  const leading = LEADING_PERIOD.exec(title.trim())
  if (leading) return { title: leading[2].trim(), period: leading[1].trim() }
  return { title, period: null }
}

/**
 * 단락 시기 표기 — 제목 끝에 붙은 '2025-06-13'·'2025-06'·'1950-06-25 ~ 1950-07-01' 같은 ISO 꼴은
 * 읽기 좋게 '2025년 6월 13일'로 바꾼다(BC '-0050-03-15'는 'BC 50년 3월 15일'). 이미 한글 표기면 그대로.
 * 범위의 뒤쪽이 앞과 같은 해면 뒤쪽 연도는 뺀다 → '2025년 6월 13일 ~ 6월 24일'.
 */
export function formatPeriodLabel(period: string): string {
  let previousYear: string | null = null
  return period.replace(/(^|[^\d-])(-?)(\d{4})-(\d{2})(?:-(\d{2}))?(?![\d])/g, (_match, lead: string, bcSign: string, yearText: string, monthText: string, dayText?: string) => {
    const yearNumber = Number(yearText)
    const yearLabel = bcSign ? `BC ${yearNumber}년` : `${yearNumber}년`
    const sameYear = previousYear === `${bcSign}${yearText}`
    previousYear = `${bcSign}${yearText}`
    const monthDay = `${Number(monthText)}월${dayText ? ` ${Number(dayText)}일` : ''}`
    return `${lead}${sameYear ? '' : `${yearLabel} `}${monthDay}`
  })
}

/** 제목에 날짜가 없을 때 본문 첫머리('1914년 6월 28일 사라예보에서...')에서 시기를 뽑는다 */
export function extractBodyLeadPeriod(html: string | null | undefined): string | null {
  if (!html) return null
  const text = html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const match = BODY_LEAD_PERIOD.exec(text)
  return match ? match[1].trim() : null
}

/* ───────────────────────── 긴 배경 줄여 보기 ───────────────────────── */

/**
 * 이 글자수를 넘는 배경은 '줄여 보기'를 쓸 수 있다(요약 + 단락 제목만).
 * 실DB 504건 중 배경 있는 161건의 중앙값이 1,184자(본문 880px·15.5px에서 약 600px, 한 화면 남짓) —
 * 그보다 긴 배경(78건)부터 전개를 화면 아래로 밀어낸다.
 */
export const LONG_BACKGROUND_CHARS = 1200
/** 줄여 보기에서 요약을 몇 줄로 자를지 판정하는 글자수 — 이보다 짧으면 요약은 자르지 않는다 */
export const LEAD_CLAMP_CHARS = 240

/** 태그·엔티티를 걷어낸 글자수 — 길이 판정용(화면 측정은 content-visibility 추정 높이에 속는다) */
export function plainTextLength(html?: string | null): number {
  if (!html) return 0
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&[a-z]+;|&#\d+;/gi, '_')
    .replace(/\s+/g, ' ')
    .trim().length
}

/** 배경 전체(요약 + 번호 단락 제목·본문)의 글자수 */
export function backgroundLength(
  leadHtml: string | null | undefined,
  rows: ReadonlyArray<{ title?: string | null; content?: string | null }>,
): number {
  return rows.reduce(
    (sum, row) => sum + plainTextLength(row.title) + plainTextLength(row.content),
    plainTextLength(leadHtml),
  )
}

/**
 * 처음 열었을 때 배경을 줄여 둘까.
 *
 * 길기만 해서는 안 된다 — 긴 배경 48건(2,500자↑) 중 13건은 전개·여파가 **둘 다 없어** 배경이 곧
 * 본문 전부다. 그걸 줄이면 읽을 것을 숨긴다. 뒤에 읽을 본문(전개·여파·하위 사건)이 있을 때만 줄인다 —
 * 배경이 전개를 화면 아래로 밀어내는 게 줄여 보기가 푸는 문제다.
 */
export function shouldCollapseBackground(input: {
  length: number
  hasFollowingContent: boolean
}): boolean {
  return input.length > LONG_BACKGROUND_CHARS && input.hasFollowingContent
}

/**
 * 전개·여파의 처음 접힘 — 배경과 달리 '뒤에 본문이 있나'를 보지 않는다(전개는 본론, 여파는 끝이라).
 * 전개는 본론이라 아주 길 때만(5,000자 초과 29건 — 일본 최초 철도 전개 16,267px), 여파는 2,500자 초과(36건).
 * 그보다 짧아도 1,200자를 넘으면 '줄여 보기' 버튼은 늘 있다.
 */
export const LONG_NARRATIVE_CHARS = 5000
export const LONG_AFTERMATH_CHARS = 2500

export function shouldCollapseLongSection(kind: 'narrative' | 'aftermath', length: number): boolean {
  return length > (kind === 'narrative' ? LONG_NARRATIVE_CHARS : LONG_AFTERMATH_CHARS)
}

/* ───────────── 요약·배경 중복 감지 및 배경 → 전개 단락 분리 ───────────── */

function normalizePlainText(html?: string | null): string {
  if (!html) return ''
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** 요약(description)과 배경(background) 첫 도입부가 중복 서술되었는지 판정 */
export function detectSummaryBackgroundOverlap(
  description?: string | null,
  backgroundHtml?: string | null,
): boolean {
  const desc = normalizePlainText(description)
  const bg = normalizePlainText(backgroundHtml)
  if (desc.length < 20 || bg.length < 20) return false
  const firstSentence = (text: string) => text.split(/(?<=[.다요])\s+/)[0] ?? text
  const descFirst = firstSentence(desc)
  const bgFirst = firstSentence(bg)
  const compact = (text: string) => text.replace(/[\s,·.'"‘’“”()[\]]/g, '')
  const descCompact = compact(descFirst)
  const bgCompact = compact(bgFirst)
  if (descCompact.length >= 20 && bgCompact.length >= 20 && descCompact.slice(0, 20) === bgCompact.slice(0, 20)) {
    return true
  }
  const sameOpening =
    descCompact.length >= 12 &&
    bgCompact.length >= 12 &&
    descCompact.slice(0, 12) === bgCompact.slice(0, 12)
  const bothDefinitional =
    /(?:사건|조치|선언|통첩|결의|회담|전투|전쟁|협정|조약)이다\.?$/.test(descFirst) &&
    /(?:사건|조치|선언|통첩|결의|회담|전투|전쟁|협정|조약)이다\.?$/.test(bgFirst)
  return sameOpening && bothDefinitional
}

/** 리치텍스트 HTML을 빈 줄(`<div><br></div>`, `</p><p>`, `\n\n`) 단위의 문단 블록으로 나눈다 */
export function splitHtmlParagraphBlocks(html?: string | null): string[] {
  if (!html) return []
  const rawBlocks = html
    .replace(/<div>\s*<br\s*\/?>\s*<\/div>/gi, '\n\n')
    .replace(/<p>\s*<br\s*\/?>\s*<\/p>/gi, '\n\n')
    .replace(/<\/p>\s*<p[^>]*>/gi, '</p>\n\n<p>')
    .split(/\n{2,}/)
    .map((chunk) =>
      chunk
        .replace(/^<div>([\s\S]*)<\/div>$/i, '$1')
        .trim(),
    )
    .filter((chunk) => plainTextLength(chunk) > 0)

  return rawBlocks.map((chunk) => (/^<(p|div|ul|ol|blockquote)\b/i.test(chunk) ? chunk : `<p>${chunk}</p>`))
}

/** 문단 본문에서 짧은 단락 제목 후보를 뽑는다 */
export function deriveParagraphTitle(blockHtml: string, index: number): string {
  const period = extractBodyLeadPeriod(blockHtml)
  const plain = normalizePlainText(blockHtml)
  const firstSentence = plain.split(/(?<=[.다요])\s+/)[0] ?? plain
  const clause = firstSentence
    .replace(/^\d{3,4}년(?:\s*\d{1,2}월)?(?:\s*\d{1,2}일)?\s*/, '')
    .split(/[,—–]/)[0]
    .trim()
  const trimmed = clause.length > 26 ? `${clause.slice(0, 26).trim()}…` : clause
  if (period && trimmed) return `${period} · ${trimmed}`
  return trimmed || `전개 ${index + 1}`
}
