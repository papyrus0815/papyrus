import type { EventItem } from '@/src/shared/api/types'
import { stripHtmlToPlain } from '@/src/shared/lib/text'

export interface EventMatch {
  /** 이름에서 찾았나, 장소·낱말·본문에서 찾았나 */
  where: 'name' | 'content'
  /** 이름이 찾는 말과 똑같은가 */
  isExact: boolean
  /** 내용에서 찾았을 때 그 앞뒤 글 */
  snippet: string | null
}

const SNIPPET_BEFORE = 16
const SNIPPET_AFTER = 60

/** '제1차'의 '제' — 붙여 적기도 빼고 적기도 해서 없는 셈 친다 */
const ORDINAL_PREFIX = /(^|[^가-힣])제(?=\d)/g

const squeeze = (text: string) =>
  text.toLowerCase().replace(ORDINAL_PREFIX, '$1').replace(/\s+/g, '')

/** 띄어쓰기를 따지지 않고 찾아, 본래 글에서의 자리를 돌려준다 */
export function findTextRange(text: string, query: string): [number, number] | null {
  const wanted = squeeze(query)
  if (!wanted) return null
  const letters: string[] = []
  const places: number[] = []
  for (let place = 0; place < text.length; place += 1) {
    if (/\s/.test(text[place])) continue
    if (
      text[place] === '제' &&
      /\d/.test(text[place + 1] ?? '') &&
      !/[가-힣]/.test(text[place - 1] ?? '')
    ) {
      continue
    }
    // 소문자로 바꾸면 길어지는 글자가 있어 첫 글자만 쓴다
    letters.push(text[place].toLowerCase()[0])
    places.push(place)
  }
  const found = letters.join('').indexOf(wanted)
  return found < 0 ? null : [places[found], places[found + wanted.length - 1] + 1]
}

// 글자를 칠 때마다 천 건의 본문을 다시 풀지 않게 한 번 푼 글을 들고 있는다
const plainTexts = new WeakMap<EventItem, { plain: string; squeezed: string }>()

function readDescription(event: EventItem) {
  const kept = plainTexts.get(event)
  if (kept) return kept
  const plain = stripHtmlToPlain(event.description).replace(/\s+/g, ' ').trim()
  const made = { plain, squeezed: squeeze(plain) }
  plainTexts.set(event, made)
  return made
}

function cutAround(text: string, query: string): string {
  const range = findTextRange(text, query)
  if (!range) return text
  const from = Math.max(0, range[0] - SNIPPET_BEFORE)
  const until = Math.min(text.length, range[1] + SNIPPET_AFTER)
  return `${from > 0 ? '…' : ''}${text.slice(from, until).trim()}${until < text.length ? '…' : ''}`
}

/** 사건에서 찾는 말이 나오는 곳 — 이름이 먼저, 없으면 장소·낱말·본문 */
export function matchEvent(event: EventItem, query: string): EventMatch | null {
  const wanted = squeeze(query)
  if (!wanted) return null
  const has = (text?: string | null) => Boolean(text && squeeze(text).includes(wanted))

  if (has(event.title)) {
    return { where: 'name', isExact: squeeze(event.title) === wanted, snippet: null }
  }
  const otherName = [event.subtitle, event.originalTitle, event.seriesTitle].find(has)
  if (otherName) return { where: 'name', isExact: false, snippet: otherName }

  const content = (snippet: string): EventMatch => ({
    where: 'content',
    isExact: false,
    snippet,
  })
  if (event.location && has(event.location)) return content(event.location)
  const keyword = event.keywords?.find(has)
  if (keyword) return content(`#${keyword}`)
  const { plain, squeezed } = readDescription(event)
  return squeezed.includes(wanted) ? content(cutAround(plain, query)) : null
}
