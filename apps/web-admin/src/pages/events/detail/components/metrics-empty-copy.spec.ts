import { metricsEmptyCopy } from './metrics-empty-copy'

describe('metricsEmptyCopy — 분야에 맞춘 결과·수치 빈 화면', () => {
  it('경제 사건은 지표를 말하고 영토·국가 변동을 권하지 않는다', () => {
    const copy = metricsEmptyCopy('ECONOMY', false)
    expect(copy.title).toContain('지표')
    expect(copy.primaryLabel).toBe('지표 기록')
    expect(copy.description).not.toMatch(/병력|사상자/)
    expect(copy.suggestTerritory).toBe(false)
    expect(copy.suggestPower).toBe(false)
  })

  it('군사 맥락은 분야 표기와 상관없이 전력·피해 문구', () => {
    expect(metricsEmptyCopy('POLITICS', true).primaryLabel).toBe('피해·규모 기록')
    expect(metricsEmptyCopy('MILITARY', false).suggestTerritory).toBe(true)
  })

  it('정치는 득표·의석, 모르는 분야는 일반 문구', () => {
    expect(metricsEmptyCopy('POLITICS', false).primaryLabel).toBe('득표·의석 기록')
    expect(metricsEmptyCopy('???', false).primaryLabel).toBe('수치 기록')
    expect(metricsEmptyCopy(null, false).suggestTerritory).toBe(true)
  })

  it('읽기 전용은 짧은 안내', () => {
    expect(metricsEmptyCopy('ECONOMY', false, true).description).toBe('이 사건에는 아직 기록된 수치가 없어요.')
  })
})
