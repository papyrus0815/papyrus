import type {
  GeminiClientService,
  GeminiGroundingSource,
} from '../infrastructure/gemini.service'
import { wrapUntrustedDocumentBoundary } from '../domain/pii-security-guardrail'

/** 모델이 배운 지식은 몇 해 묵어 있다 — 이 안쪽의 일은 인터넷에서 확인한다 */
const RECENT_YEARS = 10
/** 이보다 길면 기사·원문을 붙여 넣은 것이라 그 글을 그대로 믿는다 */
const MAX_LOOKUP_TEXT = 300
const MAX_BRIEF = 2_000
const RETRY_WITHIN_MS = 25_000
const MAX_LIST_BRIEF = 2_500

const RECENT_WORDS =
  /최근|최신|올해|금년|작년|지난해|재작년|내년|지난달|이번|지난주|어제|그제|오늘(?!날)|요즘|방금|현재/

export type WebCheck = 'checked' | 'notFound' | 'failed'

export interface RecentEventLookup {
  status: WebCheck
  /** 초안을 쓸 때 근거로 삼을 조사 내용 — 확인했을 때만 있다 */
  brief: string | null
  sources: GeminiGroundingSource[]
}

/** 한국 날짜로 오늘 */
export function koreanToday(now = new Date()) {
  const shifted = new Date(now.getTime() + 9 * 60 * 60 * 1000)
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    label: `${shifted.getUTCFullYear()}년 ${shifted.getUTCMonth() + 1}월 ${shifted.getUTCDate()}일`,
  }
}

export const isRecentYear = (year: number, now = new Date()) =>
  year >= koreanToday(now).year - RECENT_YEARS

/**
 * 입력만 보고 최근 일인지 가린다.
 * 'unknown'이면 초안을 먼저 써 보고 그 날짜로 다시 판단한다.
 */
export function guessRecency(
  text: string,
  now = new Date(),
): 'recent' | 'old' | 'unknown' {
  if (text.length > MAX_LOOKUP_TEXT) return 'old'
  const years = [...text.matchAll(/(?<!\d)(\d{1,4})\s*년(?!\s*(?:전쟁|간|대|만))/g)]
    .map((match) => Number(match[1]))
    .concat(
      [...text.matchAll(/(?<!\d)(1\d{3}|20\d{2})(?=\s|\)|$)/g)].map((match) =>
        Number(match[1]),
      ),
    )
  if (/기원전|\bBC\b/i.test(text)) return 'old'
  if (years.some((year) => isRecentYear(year, now))) return 'recent'
  // '7년'처럼 짧은 수는 연도가 아닐 수 있다
  if (years.some((year) => year >= 100)) return 'old'
  return RECENT_WORDS.test(text) ? 'recent' : 'unknown'
}

/** 써 놓은 초안의 날짜로 보아 인터넷 확인이 필요한지 */
export function draftNeedsLookup(
  draft: { startDate?: unknown; startEra?: unknown } | null,
  now = new Date(),
): boolean {
  if (!draft || draft.startEra === 'BC') return false
  const year = /^(\d{1,4})/.exec(String(draft.startDate ?? ''))?.[1]
  return year === undefined || isRecentYear(Number(year), now)
}

/** 인터넷에서 사건의 사실만 모아 온다. 실패해도 던지지 않고 못 찾았다고 알린다 */
export async function lookUpRecentEvent(
  geminiClient: GeminiClientService,
  input: { query: string; preferredModel?: string | null },
  now = new Date(),
): Promise<RecentEventLookup> {
  const today = koreanToday(now).label
  const systemInstruction = [
    `오늘은 ${today}(한국 시간)입니다. 당신이 배운 지식은 오래됐으니 기억으로 답하지 말고, 반드시 Google 검색을 여러 번 하여 확인한 사실만 적으십시오.`,
    '사용자가 말한 사건 하나를 찾아 등록에 쓸 사실을 한국어로 정리하십시오.',
    '"최근", "가장 최근", "이번"은 오늘을 기준으로 이미 일어난 가장 가까운 일을 뜻합니다. 더 나중에 열린 것이 없는지 한 번 더 검색하십시오.',
    '같은 이름의 일이 여러 번 있었으면 못 찾은 것이 아닙니다. 사용자가 때를 말하지 않았다면 이미 일어난 것 가운데 가장 가까운 하나를 골라 그것만 정리하십시오.',
    '첫 줄에는 검색으로 그 사건을 확인했으면 "확인: 예", 찾지 못했으면 "확인: 아니오"만 적으십시오.',
    '그다음 줄부터 항목마다 한 줄로: 공식 이름, 시작일과 종료일(현지 날짜, 연-월-일), 장소, 참여한 나라, 핵심 인물과 당시 직책, 무슨 일이 있었는지, 결과, 아직 진행 중이거나 예정인지.',
    '검색 결과에 없는 것은 "확인 안 됨"이라고 적고 짐작으로 채우지 마십시오. 보도가 엇갈리면 정부·국제기구 발표를 따르십시오.',
  ].join('\n')
  return searchTwice(geminiClient, {
    systemInstruction,
    userPrompt: `찾을 사건: ${input.query}`,
    timeoutMs: 30_000,
    maxBrief: MAX_BRIEF,
    preferredModel: input.preferredModel,
  })
}

/** 모델이 검색을 건너뛰고 기억으로 답할 때가 있어 한 번은 다시 시킨다 */
async function searchTwice(
  geminiClient: GeminiClientService,
  input: {
    systemInstruction: string
    userPrompt: string
    timeoutMs: number
    maxBrief: number
    preferredModel?: string | null
  },
): Promise<RecentEventLookup> {
  const startedAt = Date.now()
  let saidNo = false
  for (let attempt = 0; attempt < 2; attempt += 1) {
    // 첫 답이 늦었으면 더 기다리게 하지 않는다
    if (Date.now() - startedAt > RETRY_WITHIN_MS) break
    try {
      const answer = await geminiClient.generateTextOrJson({
        systemInstruction: input.systemInstruction,
        userPrompt: input.userPrompt,
        useGoogleSearch: true,
        primaryTimeoutMs: input.timeoutMs,
        temperature: 0,
        preferredModel: input.preferredModel,
      })
      const sources = answer.groundingSources ?? []
      const text = answer.text.trim()
      if (/^\W*확인\W*아니오/.test(text)) {
        saidNo = true
        continue
      }
      if ((answer.searchedWeb || sources.length > 0) && text) {
        return { status: 'checked', brief: text.slice(0, input.maxBrief), sources }
      }
    } catch {
      return { status: 'failed', brief: null, sources: [] }
    }
  }
  return { status: saidNo ? 'notFound' : 'failed', brief: null, sources: [] }
}

/**
 * 묶음 사건이 요즘까지 이어지는 일이면 어느 해부터 인터넷에서 찾아볼지. 옛일이면 null.
 * 끝을 적지 않은 옛 사건도 많으니, 끝이 비었다는 것만으로는 이어진다고 보지 않는다.
 */
export function recentSearchStart(
  input: {
    startYear: number | null
    endYear: number | null
    /** 국면과 하위 사건에 적힌 해(서기) */
    knownYears: readonly number[]
  },
  now = new Date(),
): number | null {
  const thisYear = koreanToday(now).year
  const known = input.knownYears.filter((year) => year <= thisYear)
  const lastKnown = Math.max(input.startYear ?? 0, ...known)
  if (input.endYear !== null && !isRecentYear(input.endYear, now)) return null
  const isOngoing =
    input.endYear !== null || isRecentYear(lastKnown, now) || lastKnown >= 1945
  if (!isOngoing) return null
  // 마지막으로 적힌 해에도 빠진 일이 있을 수 있어 그해부터 다시 본다
  return Math.max(thisYear - RECENT_YEARS, Math.min(lastKnown, thisYear - 1))
}

/** 가까운 해는 하나씩, 그보다 앞은 한꺼번에 묻는다 — 여러 해를 몰아 물으면 최근 일을 빠뜨린다 */
const YEARS_ASKED_ALONE = 3

export function splitYears(fromYear: number, lastYear: number, now = new Date()): string[] {
  const today = koreanToday(now)
  const periods: string[] = []
  let year = lastYear
  // 해가 바뀐 지 얼마 안 됐으면 올해만 따로 찾을 것이 없다
  if (year === today.year && today.month <= 3 && year > fromYear) {
    periods.push(`${year - 1}년과 ${year}년`)
    year -= 2
  }
  while (year >= fromYear && periods.length < YEARS_ASKED_ALONE) {
    periods.push(`${year}년`)
    year -= 1
  }
  if (year === fromYear) periods.push(`${year}년`)
  else if (year > fromYear) periods.push(`${fromYear}년부터 ${year}년`)
  return periods
}

/** 묶음 사건에 속하는 최근 일들을 해마다 찾아 목록으로 모은다 */
export async function lookUpRecentChildren(
  geminiClient: GeminiClientService,
  input: {
    title: string
    fromYear: number
    untilYear: number | null
    context: string
    preferredModel?: string | null
  },
  now = new Date(),
): Promise<RecentEventLookup & { missedPeriods: string[] }> {
  const today = koreanToday(now)
  const periods = splitYears(
    input.fromYear,
    Math.min(today.year, input.untilYear ?? today.year),
    now,
  )
  const answers = await Promise.all(
    periods.map((period) =>
      searchTwice(geminiClient, {
        systemInstruction: [
          `오늘은 ${today.label}(한국 시간)입니다. 당신이 배운 지식은 오래됐으니 기억으로 답하지 말고, 반드시 Google 검색을 여러 번 하여 확인한 사실만 적으십시오.`,
          `사용자가 말한 묶음 사건에 속하는 중요한 일을 ${period} 안에서 찾으십시오. 그 기간의 처음부터 끝까지 빠짐없이 살피십시오.`,
          '전투·공습·작전·휴전·회담·협정·선언처럼 따로 등록할 만한 일만 고르고, 큰 일부터 많아야 8건을 적으십시오.',
          '첫 줄에는 하나라도 검색으로 확인했으면 "확인: 예", 아무것도 찾지 못했으면 "확인: 아니오"만 적으십시오.',
          '그다음부터 한 건에 한 줄로: 시작일(~종료일, 현지 날짜, 연-월-일) | 이름 | 장소 | 누가 무엇을 했는지와 결과.',
          '오늘 이후로 예정된 일은 적지 마십시오. 검색 결과에 없는 것은 짐작으로 채우지 말고, 보도가 엇갈리면 여러 언론과 정부·국제기구 발표가 일치하는 쪽을 따르십시오.',
        ].join('\n'),
        userPrompt: [
          `묶음 사건: ${input.title}`,
          wrapUntrustedDocumentBoundary(input.context),
        ].join('\n'),
        timeoutMs: 40_000,
        maxBrief: MAX_LIST_BRIEF,
        preferredModel: input.preferredModel,
      }),
    ),
  )
  const briefs = answers.flatMap(({ brief }, index) =>
    brief ? [`[${periods[index]}]\n${brief}`] : [],
  )
  const seenTitles = new Set<string>()
  return {
    status:
      briefs.length > 0
        ? 'checked'
        : answers.some(({ status }) => status === 'failed')
          ? 'failed'
          : 'notFound',
    brief: briefs.length > 0 ? briefs.join('\n\n') : null,
    sources: answers
      .flatMap(({ sources }) => sources)
      .filter(({ title }) => !seenTitles.has(title) && seenTitles.add(title)),
    missedPeriods: periods.filter((_period, index) => answers[index].status === 'failed'),
  }
}

/** 하위 사건을 찾을 때 얹는 최근 조사 */
export const recentChildrenBlock = (brief: string) =>
  [
    '[방금 인터넷에서 확인한 최근의 일 — 기억보다 아래를 우선할 것. 여기 있으면서 "이미 등록된 하위 사건"에 없는 중요한 일을 가장 최근 해부터 먼저 childEvents에 넣되 모두 합쳐 10건까지 넣고, 자리가 남을 때만 그 이전의 빠진 사건 가운데 확실히 아는 것을 넣을 것. 아래에 없는 세부(사상자 수·발언·날짜)를 지어내지 말고, 그래서 개요가 짧아지는 것은 괜찮다. 다른 일을 아우르는 큰 사건과 그 안의 한 장면이 겹치면 큰 사건 하나만 넣을 것]',
    wrapUntrustedDocumentBoundary(brief),
  ].join('\n')

/** 조사 내용을 초안 프롬프트에 얹는다 */
export const webBriefBlock = (brief: string) =>
  [
    '[방금 인터넷에서 확인한 사실 — 날짜·장소·나라·인물·결과는 기억이나 아카이브 기록보다 아래를 우선하고, "확인 안 됨"인 칸은 null로 둘 것]',
    wrapUntrustedDocumentBoundary(brief),
  ].join('\n')

/** 확인하지 못한 최근 일은 그럴듯하게 지어내지 않고 비워 두게 한다 */
export const UNCHECKED_BLOCK =
  '[주의: 인터넷에서 이 사건을 확인하지 못했다. 입력에 적혀 있거나 확실히 아는 것만 쓰고, 날짜·장소·인물·결과가 확실하지 않으면 null(배열은 빈 배열)로 두며, 개요에도 추측한 경과나 결과를 쓰지 말 것. 이때는 개요의 최소 글자 수를 지키지 않아도 된다.]'

export const WEB_CHECK_NOTICE: Record<Exclude<WebCheck, 'checked'>, string> = {
  notFound:
    '인터넷에서 이 사건을 찾지 못했어요. 날짜와 사람이 맞는지 꼭 살펴봐 주세요.',
  failed:
    '인터넷에서 확인하지 못하고 썼어요. 최근 일은 틀릴 수 있으니 날짜와 사람을 꼭 살펴봐 주세요.',
}
