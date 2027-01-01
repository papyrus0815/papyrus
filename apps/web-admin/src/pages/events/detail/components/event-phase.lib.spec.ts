import { compareDatedEventStart } from './collection-development.lib'
import {
  assignPhases,
  datedPhases,
  isoToPhasePoint,
  phaseBoundaryIssues,
  pointBefore,
  phaseReach,
  phaseReachLabel,
  orderByPhase,
  type PhaseReach,
  childStartKey,
  formatPhasePoint,
  parsePhasePoint,
  phaseRangeLabel,
  type EventPhase,
} from './event-phase.lib'

const phase = (id: string, order: number, start: [number, number?, number?], end?: [number, number?, number?]): EventPhase => ({
  id,
  title: id,
  order,
  startEra: 'AD',
  startYear: start[0],
  startMonth: start[1] ?? null,
  startDay: start[2] ?? null,
  endEra: end ? 'AD' : null,
  endYear: end?.[0] ?? null,
  endMonth: end?.[1] ?? null,
  endDay: end?.[2] ?? null,
})

// 입법의회기 1~3국면
const phases = [phase('p1', 0, [1791, 10], [1792, 3]), phase('p2', 1, [1792, 4], [1792, 7]), phase('p3', 2, [1792, 8], [1792, 9])]
const day = (id: string, iso: string, extra: Partial<{ phaseId: string }> = {}) => ({
  id,
  startDate: `${iso}T00:00:00.000Z`,
  startDatePrecision: 'day',
  ...extra,
})

describe('assignPhases', () => {
  it('시작일이 든 국면으로 자동 배정 — 경계의 월말·월초도', () => {
    const result = assignPhases(phases, [
      day('opening', '1791-10-01'),
      day('girondin', '1792-03-10'),
      day('guillotine', '1792-04-25'),
      day('patrie', '1792-07-11'),
      day('august10', '1792-08-10'),
      day('dissolve', '1792-09-20'),
    ])
    expect([...result.values()].map((value) => value.phaseId)).toEqual(['p1', 'p1', 'p2', 'p2', 'p3', 'p3'])
    expect(result.get('opening')?.manual).toBe(false)
  })
  it('손 지정이 날짜보다 우선, 목록에 없는 국면 id는 무시', () => {
    const result = assignPhases(phases, [
      day('brunswick', '1792-07-25', { phaseId: 'p3' }),
      day('stray', '1792-07-25', { phaseId: 'gone' }),
    ])
    expect(result.get('brunswick')).toEqual({ phaseId: 'p3', manual: true })
    expect(result.get('stray')).toEqual({ phaseId: 'p2', manual: false })
  })
  it('국면 밖이면 null, 끝을 비운 국면은 다음 국면 전까지', () => {
    const open = [phase('a', 0, [1792, 1]), phase('b', 1, [1792, 6])]
    const result = assignPhases(open, [day('x', '1792-05-31'), day('y', '1792-06-01'), day('z', '1791-12-31')])
    expect(result.get('x')?.phaseId).toBe('a')
    expect(result.get('y')?.phaseId).toBe('b')
    expect(result.get('z')?.phaseId).toBeNull()
  })
  it('연도만 아는 사건은 그해 한가운데로', () => {
    expect(childStartKey({ id: 'y', startDate: '1792-01-01T00:00:00.000Z', startDatePrecision: 'year' })).toBe(17920701)
  })
  it('국면이 그해 중반에 끝나도(예: 523–524.6) 연도만 아는 그해 사건(524년)은 국면 사이로 빠지지 않고 해당 국면에 배정된다', () => {
    const burgundianPhases = [
      phase('p1', 0, [500], [500]),
      phase('p2', 1, [523], [524, 6]),
      phase('p3', 2, [532], [534]),
    ]
    const godomarRecovery = {
      id: 'godomar-524',
      startDate: '0524-01-01T00:00:00.000Z',
      startDatePrecision: 'year',
      endDate: '0524-01-01T00:00:00.000Z',
      endDatePrecision: 'year',
    }
    const assigned = assignPhases(burgundianPhases, [godomarRecovery])
    expect(assigned.get('godomar-524')).toEqual({ phaseId: 'p2', manual: false })
    expect(phaseReach(burgundianPhases, godomarRecovery)).toEqual({
      from: 2,
      to: 2,
      outside: null,
      manual: false,
    })
  })
  it('월만 아는 사건(1914.7)도 그달 말에 시작하는 국면(1914.7.28–1914.12)과 겹치면 국면 전으로 빠지지 않고 배정된다', () => {
    const wwiPhases = [phase('opening', 0, [1914, 7, 28], [1914, 12])]
    const julyCrisisEvent = {
      id: 'july-month-only',
      startDate: '1914-07-01T00:00:00.000Z',
      startDatePrecision: 'month',
    }
    expect(assignPhases(wwiPhases, [julyCrisisEvent]).get('july-month-only')?.phaseId).toBe('opening')
  })
})

describe('compareDatedEventStart — 같은 해 안의 정밀도 정렬', () => {
  it('같은 해(524년) 안에서는 월·일 확정 사건(524.5.1, 524.6.25)이 먼저 오고 연도만 아는 사건(524년)이 뒤에 선다', () => {
    const items = [
      { id: 'godomar', startDate: '0524-01-01', startDatePrecision: 'year' },
      { id: 'vezeronce', startDate: '0524-06-25', startDatePrecision: 'day' },
      { id: 'sigismund', startDate: '0524-05-01', startDatePrecision: 'day' },
      { id: 'invasion', startDate: '0523-01-01', startDatePrecision: 'year' },
    ]
    items.sort(compareDatedEventStart)
    expect(items.map((item) => item.id)).toEqual(['invasion', 'sigismund', 'vezeronce', 'godomar'])
  })
})

describe('기간 입력·표기', () => {
  it('여러 표기를 읽는다', () => {
    expect(parsePhasePoint('1791.10')).toEqual({ era: 'AD', year: 1791, month: 10, day: null })
    expect(parsePhasePoint('1792-08-10')).toEqual({ era: 'AD', year: 1792, month: 8, day: 10 })
    expect(parsePhasePoint('1792년 8월 10일')).toEqual({ era: 'AD', year: 1792, month: 8, day: 10 })
    expect(parsePhasePoint('기원전 49')).toEqual({ era: 'BC', year: 49, month: null, day: null })
    expect(parsePhasePoint('')).toBeNull()
    expect(parsePhasePoint('1792.13')).toBeUndefined()
    expect(parsePhasePoint('언젠가')).toBeUndefined()
  })
  it('표기는 입력의 역', () => {
    expect(formatPhasePoint('AD', 1791, 10, null)).toBe('1791.10')
    expect(formatPhasePoint('BC', 49, null, null)).toBe('기원전 49')
    expect(phaseRangeLabel(phases[0])).toBe('1791.10–1792.3')
  })
})

describe('datedPhases', () => {
  it('국면을 시간축 날짜 꼴로 — 빈 끝은 다음 국면 시작까지, 월만 적은 끝은 그달 말일', () => {
    const open = [phase('a', 0, [1792, 2]), phase('b', 1, [1792, 9], [1792, 12])]
    expect(datedPhases(open).map((item) => [item.position, item.startDate, item.startDatePrecision, item.endDate])).toEqual([
      [1, '1792-02-01', 'month', '1792-09-01'],
      [2, '1792-09-01', 'month', '1792-12-31'],
    ])
    expect(datedPhases([phase('c', 0, [1792, 2], [1792, 2])])[0].endDate).toBe('1792-02-29')
  })
})

describe('phaseReach', () => {
  const span = (id: string, start: string, end: string) => ({
    id,
    startDate: `${start}T00:00:00.000Z`,
    startDatePrecision: 'day',
    endDate: `${end}T00:00:00.000Z`,
    endDatePrecision: 'day',
  })
  it('여러 국면에 걸치면 시작 국면–끝 국면', () => {
    expect(phaseReachLabel(phaseReach(phases, span('war', '1792-04-20', '1797-10-17')))).toBe('2–3국면')
    expect(phaseReachLabel(phaseReach(phases, span('crisis', '1792-06-01', '1792-06-30')))).toBe('2국면')
  })
  it('국면 밖은 전·후로 나눈다, 손 지정은 그 하나', () => {
    expect(phaseReachLabel(phaseReach(phases, span('early', '1789-05-05', '1791-09-30')))).toBe('국면 전')
    expect(phaseReachLabel(phaseReach(phases, span('late', '1792-10-01', '1793-06-02')))).toBe('국면 후')
    expect(phaseReachLabel(phaseReach(phases, { ...span('manual', '1792-04-20', '1797-10-17'), phaseId: 'p3' }))).toBe('3국면')
  })
})

describe('국면 경계', () => {
  it('겹침과 틈을 찾는다', () => {
    const list = [phase('a', 0, [1792, 4], [1792, 9]), phase('b', 1, [1792, 8], [1792, 10]), phase('c', 2, [1793, 1])]
    expect(phaseBoundaryIssues(list)).toEqual([
      { overlap: false, gapDays: null },
      { overlap: true, gapDays: null },
      { overlap: false, gapDays: 61 },
    ])
    expect(phaseBoundaryIssues(phases).every((issue) => !issue.overlap && issue.gapDays == null)).toBe(true)
  })
  it('바로 앞 시점 — 정밀도 그대로, 해·달을 넘긴다', () => {
    expect(pointBefore({ era: 'AD', year: 1792, month: 8, day: 1 })).toEqual({ era: 'AD', year: 1792, month: 7, day: 31 })
    expect(pointBefore({ era: 'AD', year: 1793, month: 1, day: 1 })).toEqual({ era: 'AD', year: 1792, month: 12, day: 31 })
    expect(pointBefore({ era: 'AD', year: 1792, month: 4, day: null })).toEqual({ era: 'AD', year: 1792, month: 3, day: null })
    expect(pointBefore({ era: 'AD', year: 1792, month: null, day: null })).toEqual({ era: 'AD', year: 1791, month: null, day: null })
  })
  it('사건 날짜를 국면 시점으로', () => {
    expect(isoToPhasePoint('1792-08-10T00:00:00.000Z', 'day')).toEqual({ era: 'AD', year: 1792, month: 8, day: 10 })
    expect(isoToPhasePoint('1792-01-01T00:00:00.000Z', null)).toEqual({ era: 'AD', year: 1792, month: null, day: null })
  })
})

describe('orderByPhase — 같은 국면은 한 번만', () => {
  const reach = (from: number | null, outside: PhaseReach['outside'] = null): PhaseReach => ({
    from,
    to: from,
    outside,
    manual: false,
  })
  it('날짜 순으로 끼어든 다른 국면 사건을 국면별로 모은다(안은 날짜 순)', () => {
    const rows = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id }))
    const reachById = new Map([
      ['a', reach(1)],
      ['b', reach(3)],
      ['c', reach(2)],
      ['d', reach(3)],
      ['e', reach(2)],
    ])
    expect(orderByPhase(rows, reachById).map((row) => row.id)).toEqual(['a', 'c', 'e', 'b', 'd'])
  })
  it('국면 전은 맨 앞, 사이는 직전 국면 뒤, 후·미상은 끝', () => {
    const rows = ['x', 'p1', 'gap', 'p2', 'late', 'pre'].map((id) => ({ id }))
    const reachById = new Map([
      ['x', reach(null, null)],
      ['p1', reach(1)],
      ['gap', reach(null, 'between')],
      ['p2', reach(2)],
      ['late', reach(null, 'after')],
      ['pre', reach(null, 'before')],
    ])
    expect(orderByPhase(rows, reachById).map((row) => row.id)).toEqual(['pre', 'p1', 'gap', 'p2', 'x', 'late'])
  })
})
