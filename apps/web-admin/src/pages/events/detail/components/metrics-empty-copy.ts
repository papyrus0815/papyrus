/**
 * 결과·수치 탭 빈 화면 문구 — 사건 분야에 맞춘다.
 *
 * 예전엔 분야와 상관없이 '병력·사상자·피해액·득표율…'과 '피해 · 규모 수치 기록'·'영토 이전 기록'·
 * '국가 성립 · 소멸'을 늘어놓아, 국채 금리 사건에서도 전쟁 장부처럼 읽혔다. 분야마다 그 분야에서 실제로
 * 세는 숫자를 예로 들고, 영토·국가·권력 변동은 그런 일이 일어나는 분야에서만 권한다.
 */
import { type EventDomainKey, isEventDomainKey } from '@/entities/event/model/event-domain'

export interface MetricsEmptyCopy {
  title: string
  description: string
  primaryLabel: string
  /** 영토 이전·국가 성립·소멸을 권할지 */
  suggestTerritory: boolean
  /** 권력 교체·헌정·선거 안내를 둘지 */
  suggestPower: boolean
}

const COPY: Record<EventDomainKey, Pick<MetricsEmptyCopy, 'title' | 'description' | 'primaryLabel'>> = {
  MILITARY: {
    title: '아직 전력·피해 기록이 없어요',
    description: '병력·사상자·장비 손실을 출처와 함께 남기면 진영별 비교 그래프가 생겨요.',
    primaryLabel: '피해·규모 기록',
  },
  POLITICS: {
    title: '아직 득표·의석 기록이 없어요',
    description: '득표율·의석·지지율 같은 숫자를 출처와 함께 남겨요.',
    primaryLabel: '득표·의석 기록',
  },
  DIPLOMACY: {
    title: '아직 합의 수치가 없어요',
    description: '합의 금액·관세율·참가국 수 같은 숫자를 출처와 함께 남겨요.',
    primaryLabel: '수치 기록',
  },
  ECONOMY: {
    title: '아직 지표 기록이 없어요',
    description: '금리·주가·환율·거래액 같은 지표를 출처와 함께 남겨요.',
    primaryLabel: '지표 기록',
  },
  SOCIETY: {
    title: '아직 규모 기록이 없어요',
    description: '참가자·피해·이주민 수 같은 규모를 출처와 함께 남겨요.',
    primaryLabel: '규모 기록',
  },
  CULTURE: {
    title: '아직 수치 기록이 없어요',
    description: '판매량·관객 수·발행 부수 같은 숫자를 출처와 함께 남겨요.',
    primaryLabel: '수치 기록',
  },
  RELIGION: {
    title: '아직 수치 기록이 없어요',
    description: '신자 수·참가 규모 같은 숫자를 출처와 함께 남겨요.',
    primaryLabel: '수치 기록',
  },
  SCIENCE: {
    title: '아직 수치 기록이 없어요',
    description: '성능·생산량·투자액 같은 숫자를 출처와 함께 남겨요.',
    primaryLabel: '수치 기록',
  },
  OTHER: {
    title: '아직 수치 기록이 없어요',
    description: '규모·결과를 숫자로 출처와 함께 남겨요.',
    primaryLabel: '수치 기록',
  },
}

/** 영토가 옮겨 가거나 나라가 서고 무너지는 일이 일어나는 분야 */
const TERRITORY_DOMAINS: ReadonlySet<EventDomainKey> = new Set(['MILITARY', 'POLITICS', 'DIPLOMACY', 'OTHER'])

export function metricsEmptyCopy(
  domain: string | null | undefined,
  isMilitaryContext: boolean,
  readOnly = false,
): MetricsEmptyCopy {
  /* 군사 모듈이 켜진 사건(전투·전쟁 유형 등)은 분야 표기와 상관없이 전력 문구 */
  const key: EventDomainKey = isMilitaryContext ? 'MILITARY' : isEventDomainKey(domain) ? domain : 'OTHER'
  const base = COPY[key]
  const suggestTerritory = TERRITORY_DOMAINS.has(key)
  return {
    ...base,
    description: readOnly ? '이 사건에는 아직 기록된 수치가 없어요.' : base.description,
    suggestTerritory,
    suggestPower: suggestTerritory,
  }
}
