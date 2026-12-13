/**
 * 병기·장비 카탈로그 — 2차 대전 주요 함선.
 *
 * 함선 카탈로그가 0척이라 병기 총람의 '함선' 탭과 부대 상세 '배속 함선'이 늘 비어 있었다.
 * 독일·소련·일본의 대표 함선만 넣는다 — 나머지는 /weapons 화면에서 등록.
 *
 * - 운용국은 역사 국가로 잇는다. 없으면 그 쪽만 건너뛴다.
 * - 조선소는 아직 기업 시설로 등록돼 있지 않아 제조사 이름(글)만 적는다.
 * - 같은 이름 + 같은 운용국이 이미 있으면 건너뛴다(보존 모드).
 * - 배수량은 기준(standard) 배수량. 확실하지 않은 제원·날짜는 비워 둔다.
 * - 격침·자침된 함선은 상태를 '퇴역'으로, 퇴역 연도를 상실 연도로 둔다.
 */
import type { PrismaService } from '../prisma.service'

const NAZI_GERMANY = '나치 독일 (제3제국)'
const USSR = '소비에트 사회주의 공화국 연방'
const IMPERIAL_JAPAN = '일본 제국'

type Polity = typeof NAZI_GERMANY | typeof USSR | typeof IMPERIAL_JAPAN

interface VesselSeed {
  polity: Polity
  name: string
  vesselType: 'BATTLESHIP' | 'CRUISER' | 'SUBMARINE'
  manufacturer: string
  propulsionType: 'STEAM_TURBINE' | 'DIESEL_ELECTRIC'
  displacementTon?: number
  maxSpeedKnots?: number
  crewCount?: number
  lengthM?: number
  beamM?: number
  draftM?: number
  armament?: string
  /** YYYY-MM-DD */
  keelLaidDate?: string
  /** YYYY-MM-DD */
  launchedDate?: string
  firstCommissionYear: number
  introducedYear: number
  retiredYear?: number
  features?: string
  description: string
}

const VESSELS: VesselSeed[] = [
  {
    polity: NAZI_GERMANY,
    name: '비스마르크',
    vesselType: 'BATTLESHIP',
    manufacturer: '블롬 운트 포스 (함부르크)',
    propulsionType: 'STEAM_TURBINE',
    displacementTon: 41700,
    maxSpeedKnots: 30,
    crewCount: 2065,
    lengthM: 251,
    beamM: 36,
    draftM: 9.3,
    armament: '38 cm SK C/34 연장 포탑 4기(8문), 15 cm 부포 12문',
    keelLaidDate: '1936-07-01',
    launchedDate: '1939-02-14',
    firstCommissionYear: 1940,
    introducedYear: 1940,
    retiredYear: 1941,
    features: '1941년 라인 연습 작전 중 격침',
    description:
      '비스마르크급 전함 1번함. 1941년 5월 덴마크 해협 해전에서 영국 순양전함 후드를 격침했으나, 사흘 뒤 영국 함대의 추격 끝에 격침되었다.',
  },
  {
    polity: NAZI_GERMANY,
    name: '티르피츠',
    vesselType: 'BATTLESHIP',
    manufacturer: '빌헬름스하펜 해군공창',
    propulsionType: 'STEAM_TURBINE',
    displacementTon: 42900,
    maxSpeedKnots: 30,
    lengthM: 251,
    beamM: 36,
    armament: '38 cm SK C/34 연장 포탑 4기(8문)',
    keelLaidDate: '1936-11-02',
    launchedDate: '1939-04-01',
    firstCommissionYear: 1941,
    introducedYear: 1941,
    retiredYear: 1944,
    features: '노르웨이 피오르에 머물며 연합군 북극 수송선단을 견제',
    description:
      '비스마르크급 전함 2번함. 거의 출격하지 않고도 존재만으로 영국 본국 함대를 묶어 두었다. 1944년 11월 영국 공군 랭커스터 폭격기의 톨보이 폭탄에 전복되었다.',
  },
  {
    polity: NAZI_GERMANY,
    name: 'U-47',
    vesselType: 'SUBMARINE',
    manufacturer: '게르마니아 조선소 (킬)',
    propulsionType: 'DIESEL_ELECTRIC',
    displacementTon: 753,
    keelLaidDate: '1937-02-25',
    launchedDate: '1938-10-29',
    firstCommissionYear: 1938,
    introducedYear: 1938,
    retiredYear: 1941,
    features: 'VIIB형 유보트',
    description:
      '귄터 프린 함장의 VIIB형 잠수함. 1939년 10월 스캐파 플로 정박지에 침입해 영국 전함 로열 오크를 격침했다. 1941년 3월 대서양에서 실종되었다.',
  },
  {
    polity: USSR,
    name: '키로프',
    vesselType: 'CRUISER',
    manufacturer: '오르조니키제 조선소 (레닌그라드)',
    propulsionType: 'STEAM_TURBINE',
    displacementTon: 7880,
    armament: '180 mm 3연장 포탑 3기(9문)',
    firstCommissionYear: 1938,
    introducedYear: 1938,
    retiredYear: 1974,
    features: '키로프급 순양함 1번함',
    description:
      '발트 함대의 경순양함. 1941년 탈린 철수 때 기함으로 함대를 이끌었고, 레닌그라드 포위전 내내 함포로 도시 방어를 지원했다.',
  },
  {
    polity: IMPERIAL_JAPAN,
    name: '야마토',
    vesselType: 'BATTLESHIP',
    manufacturer: '구레 해군공창',
    propulsionType: 'STEAM_TURBINE',
    displacementTon: 65000,
    maxSpeedKnots: 27,
    lengthM: 263,
    beamM: 38.9,
    draftM: 11,
    armament: '46 cm 3연장 포탑 3기(9문)',
    keelLaidDate: '1937-11-04',
    launchedDate: '1940-08-08',
    firstCommissionYear: 1941,
    introducedYear: 1941,
    retiredYear: 1945,
    features: '역사상 가장 큰 주포를 단 전함',
    description:
      '야마토급 전함 1번함. 레이테만 해전에 출격했고, 1945년 4월 오키나와로 향하던 덴고 작전 중 미국 항공모함 함재기의 공격으로 격침되었다.',
  },
]

export async function seedNavalVesselCatalog(prisma: PrismaService): Promise<void> {
  console.log('\n⚓ 병기·장비 카탈로그(2차 대전 주요 함선) 시딩 시작...')

  const polityIds = new Map<Polity, string>()
  for (const name of [NAZI_GERMANY, USSR, IMPERIAL_JAPAN] as const) {
    const hc = await prisma.historicalCountry.findFirst({ where: { name }, select: { id: true } })
    if (hc) polityIds.set(name, hc.id)
    else console.warn(`  ⚠️  역사 국가를 찾을 수 없음: ${name} — 이 운용국 함선은 건너뜀`)
  }

  let created = 0
  let skipped = 0
  for (const vesselSeed of VESSELS) {
    const historicalCountryId = polityIds.get(vesselSeed.polity)
    if (!historicalCountryId) continue
    const exists = await prisma.navalVessel.findFirst({
      where: { name: vesselSeed.name, historicalCountryId },
      select: { id: true },
    })
    if (exists) {
      skipped++
      continue
    }
    await prisma.navalVessel.create({
      data: {
        name: vesselSeed.name,
        vesselType: vesselSeed.vesselType,
        historicalCountryId,
        manufacturer: vesselSeed.manufacturer,
        propulsionType: vesselSeed.propulsionType,
        displacementTon: vesselSeed.displacementTon,
        maxSpeedKnots: vesselSeed.maxSpeedKnots,
        crewCount: vesselSeed.crewCount,
        lengthM: vesselSeed.lengthM,
        beamM: vesselSeed.beamM,
        draftM: vesselSeed.draftM,
        armament: vesselSeed.armament,
        keel_laid_date: vesselSeed.keelLaidDate
          ? new Date(`${vesselSeed.keelLaidDate}T00:00:00.000Z`)
          : undefined,
        launched_date: vesselSeed.launchedDate
          ? new Date(`${vesselSeed.launchedDate}T00:00:00.000Z`)
          : undefined,
        firstCommissionYear: vesselSeed.firstCommissionYear,
        introducedYear: vesselSeed.introducedYear,
        retiredYear: vesselSeed.retiredYear,
        status: vesselSeed.retiredYear ? 'RETIRED' : undefined,
        features: vesselSeed.features,
        description: vesselSeed.description,
      },
    })
    created++
  }
  console.log(`  ✓ 함선 ${created}척 등록, ${skipped}척 이미 있어 건너뜀`)
}
