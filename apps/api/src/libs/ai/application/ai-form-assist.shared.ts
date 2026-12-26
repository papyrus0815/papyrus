/**
 * 폼 AI 서비스들(AiFormAssistService·AiEventFormAssistService)이 함께 쓰는 헬퍼.
 */
import type { PrismaService } from '../../../../prisma/prisma.service'

export function buildIsoFromParts(
  eraRaw: unknown,
  yearRaw: unknown,
  monthRaw: unknown,
  dayRaw: unknown,
): {
  date: string | null
  precision: 'year' | 'month' | 'day'
  signedYear: number | null
} {
  const yearNum =
    typeof yearRaw === 'number' && Number.isFinite(yearRaw) && yearRaw > 0
      ? Math.trunc(yearRaw)
      : null
  if (!yearNum) {
    return { date: null, precision: 'day', signedYear: null }
  }
  const isBc = String(eraRaw ?? 'AD').toUpperCase() === 'BC'
  const signedYear = isBc ? -yearNum : yearNum
  const monthNum =
    typeof monthRaw === 'number' && monthRaw >= 1 && monthRaw <= 12
      ? Math.trunc(monthRaw)
      : null
  const dayNum =
    monthNum != null &&
    typeof dayRaw === 'number' &&
    dayRaw >= 1 &&
    dayRaw <= 31
      ? Math.trunc(dayRaw)
      : null

  const precision: 'year' | 'month' | 'day' =
    monthNum == null ? 'year' : dayNum == null ? 'month' : 'day'
  const paddedYear = String(yearNum).padStart(4, '0')
  const paddedMonth = String(monthNum ?? 1).padStart(2, '0')
  const paddedDay = String(dayNum ?? 1).padStart(2, '0')
  const isoStr = `${isBc ? '-' : ''}${paddedYear}-${paddedMonth}-${paddedDay}`

  return { date: isoStr, precision, signedYear }
}

/**
 * DB 칸 길이(VARCHAR) 안으로 — 넘치면 한도 안의 마지막 문장 끝에서 자르고, 문장 끝이 없으면 글자 수로 자른다.
 * AI 서술을 늘리면서 법령 비고(191)·가문 경위(200) 저장이 길이 초과로 실패하지 않게.
 */
export function clipToSentence(
  text: string | null,
  max: number,
): string | null {
  if (!text) return text
  const trimmed = text.trim()
  if (trimmed.length <= max) return trimmed
  const head = trimmed.slice(0, max)
  const lastEnd = Math.max(
    head.lastIndexOf('다.'),
    head.lastIndexOf('. '),
    head.lastIndexOf('요.'),
  )
  return lastEnd >= max * 0.5 ? head.slice(0, lastEnd + 2).trim() : head.trim()
}

export function normalizeLookupName(raw: string): string {
  return raw
    .replace(/\s+/g, '')
    .replace(/[()（）·\-]/g, '')
    .toLowerCase()
}

export const COUNTRY_SYNONYM_FALLBACKS: Record<string, string[]> = {
  대영제국: ['영국', '그레이트브리튼왕국', '그레이트브리튼', '잉글랜드왕국'],
  영국제국: ['영국', '그레이트브리튼왕국'],
  잉글랜드: ['잉글랜드왕국', '영국'],
  영국왕국: ['잉글랜드왕국', '그레이트브리튼왕국', '영국'],
  대일본제국: ['일본제국', '일본'],
  일제: ['일본제국', '일본'],
  나치독일: ['독일제3제국', '독일'],
  독일제국: ['프로이센왕국', '프로이센', '독일'],
  바이마르공화국: ['독일'],
  프랑스제3공화국: ['프랑스'],
  프랑스제1제국: ['프랑스'],
  프랑스제국: ['프랑스제1제국', '프랑스제2제국', '프랑스'],
  프랑스왕국: ['프랑스'],
  스페인제국: ['합스부르크스페인', '카스티야왕국', '스페인왕국', '스페인'],
  합스부르크스페인: ['스페인제국', '카스티야왕국', '스페인'],
  에스파냐: ['스페인', '카스티야왕국', '스페인왕국'],
  에스파냐왕국: ['스페인왕국', '카스티야왕국', '스페인'],
  에스파냐제국: ['스페인제국', '카스티야왕국', '스페인'],
  카스티야연합왕국: ['카스티야왕국', '스페인'],
  포르투갈제국: ['포르투갈왕국', '포르투갈'],
  오스만튀르크: ['오스만제국', '튀르키예'],
  오스만투르크: ['오스만제국', '튀르키예'],
  오스만: ['오스만제국', '튀르키예'],
  터키: ['튀르키예', '오스만제국'],
  합스부르크군주국: [
    '오스트리아대공국',
    '오스트리아제국',
    '신성로마제국',
    '오스트리아',
  ],
  합스부르크제국: [
    '오스트리아제국',
    '오스트리아대공국',
    '신성로마제국',
    '오스트리아',
  ],
  오스트리아합스부르크: ['오스트리아대공국', '신성로마제국', '오스트리아'],
  신성로마: ['신성로마제국'],
  소련: ['소비에트연방', '소비에트사회주의공화국연방', '러시아'],
  소비에트연방: ['소련', '러시아'],
  러시아제국: ['러시아차르국', '러시아'],
  미합중국: ['미국'],
  중화인민공화국: ['중국'],
  중화민국: ['대만', '중국'],
  조선왕조: ['조선'],
  이씨조선: ['조선'],
  고려왕조: ['고려'],
  명나라: ['명', '대명'],
  청나라: ['청', '대청'],
  원나라: ['원', '대원'],
  당나라: ['당'],
  송나라: ['송', '북송', '남송'],
  한나라: ['한', '전한', '후한'],
  로마제국: ['고대로마', '로마'],
  동로마제국: ['비잔티움제국', '비잔틴제국'],
  비잔틴제국: ['비잔티움제국', '동로마제국'],
}

export function tryParseJson<T>(text: string): T | null {
  const cleaned = text
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  try {
    return JSON.parse(cleaned) as T
  } catch {
    return null
  }
}

export function extractSearchTokens(rawMentions: string[]): string[] {
  const tokens = new Set<string>()
  for (const mention of rawMentions) {
    const trimmed = mention.trim()
    if (trimmed.length >= 2) {
      tokens.add(trimmed)
    }
    const parts = trimmed
      .replace(/[()[\]「」『』·,.:]/g, ' ')
      .split(/\s+/)
      .map((part) => part.trim())
      .filter(
        (part) =>
          part.length >= 2 &&
          !/^(제?\d+[차세조년]|조약|협정|전쟁|전투|사건|공화국|제국|왕국)$/.test(
            part,
          ),
      )
    for (const part of parts) {
      tokens.add(part)
      if (/^[가-힣]{3,5}$/.test(part)) {
        tokens.add(part.slice(1))
      }
    }
  }
  return [...tokens].slice(0, 18)
}

/** 현대 국가·역사 국가 이름 목록 — 사건·인물·재임·조약·역사 국가 AI가 이름 맞추기에 쓴다(5분 캐시) */
export type PolityReferenceLists = {
  expiresAt: number
  modern: Array<{
    id: string
    name: string
    fullName: string | null
    localName: string | null
  }>
  historical: Array<{
    id: string
    name: string
    enName: string | null
    startEra: string | null
    startYear: number | null
    endEra: string | null
    endYear: number | null
  }>
}

/** 서비스마다 하나씩 두는 국가 이름 목록 캐시 — 계정별로 따로 담는다 */
export class PolityReferenceCache {
  private readonly cached = new Map<string, PolityReferenceLists>()

  /**
   * accountId를 주면 그 계정 소유 나라만 돌려준다. 국가는 계정별 소유라 화면의 국가 목록
   * (GET /historical-countries · /countries)과 범위가 같아야 한다 — 전체에서 찾으면 남의 계정 나라를
   * '맞췄다'고 답해, 그 나라를 쓸 수 없는 화면에선 잇지도 못하고 미등록 후보로도 안 넘어간다.
   * accountId 없이 부르면(내부 벤치마크 등) 전체 — 목록 API와 같은 규칙.
   */
  async get(prisma: PrismaService, accountId?: string): Promise<PolityReferenceLists> {
    const cacheKey = accountId ?? '*'
    const now = Date.now()
    const hit = this.cached.get(cacheKey)
    if (hit && hit.expiresAt > now) {
      return hit
    }
    const where = accountId ? { accountId } : undefined
    const [modern, historical] = await Promise.all([
      prisma.country.findMany({
        where,
        select: { id: true, name: true, fullName: true, localName: true },
      }),
      prisma.historicalCountry.findMany({
        where,
        select: {
          id: true,
          name: true,
          enName: true,
          startEra: true,
          startYear: true,
          endEra: true,
          endYear: true,
        },
      }),
    ])
    // 만료된 다른 계정 목록은 버린다 — 계정 수만큼 쌓이지 않게
    for (const [key, entry] of this.cached) {
      if (entry.expiresAt <= now) this.cached.delete(key)
    }
    const entry: PolityReferenceLists = {
      expiresAt: now + 5 * 60_000,
      modern,
      historical,
    }
    this.cached.set(cacheKey, entry)
    return entry
  }
}
