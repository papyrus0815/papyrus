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
  // 모델이 검색을 건너뛰고 기억으로 답할 때가 있어 한 번은 다시 시킨다
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const answer = await geminiClient.generateTextOrJson({
        systemInstruction,
        userPrompt: `찾을 사건: ${input.query}`,
        useGoogleSearch: true,
        primaryTimeoutMs: 30_000,
        temperature: 0,
        preferredModel: input.preferredModel,
      })
      const sources = answer.groundingSources ?? []
      const text = answer.text.trim()
      if (/^\W*확인\W*아니오/.test(text)) {
        if (attempt === 0) continue
        return { status: 'notFound', brief: null, sources: [] }
      }
      if (sources.length > 0 && text) {
        return { status: 'checked', brief: text.slice(0, MAX_BRIEF), sources }
      }
    } catch {
      return { status: 'failed', brief: null, sources: [] }
    }
  }
  return { status: 'failed', brief: null, sources: [] }
}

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
