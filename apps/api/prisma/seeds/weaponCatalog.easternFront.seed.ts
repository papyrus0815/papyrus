/**
 * 병기·장비 카탈로그 기본 시드 — 독소전쟁(1941–45) 주요 장비.
 *
 * 사건 진영의 '투입 병기'는 카탈로그에서 고르기만 하므로, 마스터가 0건이면 기능을 쓸 수 없었다
 * (docs/event-orbat-entry-review.md O2). 양측 대표 장비만 넣는다 — 나머지는 /weapons 화면에서 등록.
 *
 * - 운용국은 역사 국가(나치 독일 (제3제국) / 소비에트 사회주의 공화국 연방)로 잇는다. 없으면 그 쪽만 건너뛴다.
 * - 제조 기업은 아직 기업으로 등록돼 있지 않아 지상·항공 장비는 제조사 이름(글)만 적는다.
 * - 같은 이름 + 같은 운용국이 이미 있으면 건너뛴다(보존 모드).
 * - 제원은 대표 형식 기준의 널리 알려진 값만 넣고, 형식마다 크게 다른 값은 비워 둔다.
 * - 독일 장비의 퇴역 연도(1945)는 '이 운용국에서의' 퇴역이다.
 */
import type { PrismaService } from '../prisma.service'

const NAZI_GERMANY = '나치 독일 (제3제국)'
const USSR = '소비에트 사회주의 공화국 연방'

type Polity = typeof NAZI_GERMANY | typeof USSR

interface WeaponSeed {
  polity: Polity
  name: string
  weaponType: 'RIFLE' | 'MACHINE_GUN' | 'SUBMACHINE_GUN' | 'ARTILLERY' | 'MORTAR' | 'ROCKET_ARTILLERY'
  caliberMm?: number
  weightKg?: number
  introducedYear?: number
  retiredYear?: number
  overview: string
}

interface VehicleSeed {
  polity: Polity
  name: string
  vehicleType: 'TANK' | 'SELF_PROPELLED_ARTILLERY'
  manufacturer?: string
  armament?: string
  crewCount?: number
  weightTon?: number
  engineType?: 'DIESEL' | 'GASOLINE'
  enginePowerHp?: number
  introducedYear?: number
  retiredYear?: number
  description: string
}

interface AircraftSeed {
  polity: Polity
  name: string
  aircraftType: 'FIGHTER' | 'BOMBER'
  manufacturer?: string
  crewCount?: number
  engineCount?: number
  firstFlightYear?: number
  introducedYear?: number
  retiredYear?: number
  features?: string
  description: string
}

const WEAPONS: WeaponSeed[] = [
  {
    polity: NAZI_GERMANY,
    name: 'Kar98k 소총',
    weaponType: 'RIFLE',
    caliberMm: 7.92,
    weightKg: 3.9,
    introducedYear: 1935,
    retiredYear: 1945,
    overview: '독일 국방군의 표준 볼트액션 소총(Karabiner 98 kurz). 5발 클립 장전.',
  },
  {
    polity: NAZI_GERMANY,
    name: 'MG 34 기관총',
    weaponType: 'MACHINE_GUN',
    caliberMm: 7.92,
    introducedYear: 1934,
    retiredYear: 1945,
    overview: '세계 최초의 실용 범용기관총. 경기관총·중기관총·전차 공축기관총으로 두루 쓰였다.',
  },
  {
    polity: NAZI_GERMANY,
    name: 'MP 40 기관단총',
    weaponType: 'SUBMACHINE_GUN',
    caliberMm: 9,
    introducedYear: 1940,
    retiredYear: 1945,
    overview: 'MP 38을 양산에 맞게 고친 기관단총. 분대장·전차병·공수부대에 지급됐다.',
  },
  {
    polity: NAZI_GERMANY,
    name: '8.8 cm FlaK 18/36 고사포',
    weaponType: 'ARTILLERY',
    caliberMm: 88,
    introducedYear: 1933,
    retiredYear: 1945,
    overview: '본래 고사포지만 동부전선에서 T-34·KV-1을 상대하는 대전차포로 이름을 떨쳤다.',
  },
  {
    polity: USSR,
    name: '모신-나강 M1891/30 소총',
    weaponType: 'RIFLE',
    caliberMm: 7.62,
    weightKg: 4,
    introducedYear: 1930,
    overview: '1891년형 모신-나강을 1930년에 개량한 붉은 군대의 표준 소총. 저격형도 널리 쓰였다.',
  },
  {
    polity: USSR,
    name: 'PPSh-41 기관단총',
    weaponType: 'SUBMACHINE_GUN',
    caliberMm: 7.62,
    introducedYear: 1941,
    overview: '단순한 프레스 가공으로 대량 생산된 기관단총. 71발 드럼 탄창으로 유명하다.',
  },
  {
    polity: USSR,
    name: 'ZiS-3 76 mm 사단포',
    weaponType: 'ARTILLERY',
    caliberMm: 76.2,
    introducedYear: 1942,
    overview: '가볍고 만들기 쉬운 76.2 mm 사단포. 야포와 대전차포를 겸했다.',
  },
  {
    polity: USSR,
    name: '120-PM-38 박격포',
    weaponType: 'MORTAR',
    caliberMm: 120,
    introducedYear: 1938,
    overview: '연대급 120 mm 박격포. 독일군이 노획해 복제(Gr.W. 42)할 만큼 성능이 좋았다.',
  },
  {
    polity: USSR,
    name: 'BM-13 카추샤',
    weaponType: 'ROCKET_ARTILLERY',
    caliberMm: 132,
    introducedYear: 1941,
    overview: '트럭에 얹은 132 mm 다연장 로켓 발사기. 독일군은 \'스탈린의 오르간\'이라 불렀다.',
  },
]

const VEHICLES: VehicleSeed[] = [
  {
    polity: NAZI_GERMANY,
    name: 'Ⅲ호 전차',
    vehicleType: 'TANK',
    manufacturer: '다임러-벤츠 등',
    armament: '3.7 cm KwK 36 → 5 cm KwK 38·39 전차포, 7.92 mm MG 34',
    crewCount: 5,
    engineType: 'GASOLINE',
    enginePowerHp: 300,
    introducedYear: 1939,
    retiredYear: 1945,
    description: '바르바로사 작전 초기 독일 기갑사단의 주력 전차. T-34·KV-1을 만나며 화력 열세가 드러났다.',
  },
  {
    polity: NAZI_GERMANY,
    name: 'Ⅳ호 전차',
    vehicleType: 'TANK',
    manufacturer: '크루프',
    armament: '7.5 cm KwK 37 L/24 → KwK 40 L/43·L/48 전차포, 7.92 mm MG 34',
    crewCount: 5,
    engineType: 'GASOLINE',
    enginePowerHp: 300,
    introducedYear: 1937,
    retiredYear: 1945,
    description: '본래 지원 전차였으나 장포신 개량 뒤 전쟁 내내 생산된 독일의 실질적 주력 전차.',
  },
  {
    polity: NAZI_GERMANY,
    name: 'Ⅲ호 돌격포',
    vehicleType: 'SELF_PROPELLED_ARTILLERY',
    manufacturer: '알케트',
    armament: '7.5 cm StuK 37 L/24 → StuK 40 L/43·L/48',
    crewCount: 4,
    engineType: 'GASOLINE',
    introducedYear: 1940,
    retiredYear: 1945,
    description: 'Ⅲ호 전차 차대에 포탑 없이 주포를 얹은 돌격포. 독일 장갑차량 가운데 가장 많이 생산됐다.',
  },
  {
    polity: NAZI_GERMANY,
    name: 'Ⅴ호 전차 판터',
    vehicleType: 'TANK',
    manufacturer: 'MAN',
    armament: '7.5 cm KwK 42 L/70 전차포, 7.92 mm MG 34',
    crewCount: 5,
    weightTon: 44.8,
    engineType: 'GASOLINE',
    enginePowerHp: 700,
    introducedYear: 1943,
    retiredYear: 1945,
    description: 'T-34에 대응해 개발한 중형 전차. 1943년 쿠르스크 전투에서 처음 실전에 나섰다.',
  },
  {
    polity: NAZI_GERMANY,
    name: 'Ⅵ호 전차 티거',
    vehicleType: 'TANK',
    manufacturer: '헨셸',
    armament: '8.8 cm KwK 36 L/56 전차포, 7.92 mm MG 34',
    crewCount: 5,
    engineType: 'GASOLINE',
    enginePowerHp: 700,
    introducedYear: 1942,
    retiredYear: 1945,
    description: '두꺼운 장갑과 88 mm 주포를 갖춘 중전차. 레닌그라드 전선에서 처음 투입됐다.',
  },
  {
    polity: USSR,
    name: 'T-26 경전차',
    vehicleType: 'TANK',
    armament: '45 mm 20-K 전차포',
    crewCount: 3,
    engineType: 'GASOLINE',
    introducedYear: 1931,
    description: '비커스 6톤 전차를 면허 생산한 경전차. 1941년 개전 당시 붉은 군대에서 가장 많은 전차였다.',
  },
  {
    polity: USSR,
    name: 'BT-7 쾌속전차',
    vehicleType: 'TANK',
    armament: '45 mm 20-K 전차포',
    crewCount: 3,
    engineType: 'GASOLINE',
    introducedYear: 1935,
    description: '크리스티 현가장치를 쓴 쾌속전차. 궤도를 떼고 바퀴로도 달릴 수 있었다.',
  },
  {
    polity: USSR,
    name: 'T-34 중형전차',
    vehicleType: 'TANK',
    manufacturer: '하리코프 기관차 공장(KhPZ) 등',
    armament: '76.2 mm F-34 전차포 (T-34-85는 85 mm ZiS-S-53), 7.62 mm DT 기관총',
    crewCount: 4,
    engineType: 'DIESEL',
    enginePowerHp: 500,
    introducedYear: 1940,
    description: '경사장갑·디젤 엔진·광폭 궤도를 갖춘 중형 전차. 독소전 내내 소련 기갑의 주력이었다.',
  },
  {
    polity: USSR,
    name: 'KV-1 중전차',
    vehicleType: 'TANK',
    manufacturer: '키로프 공장',
    armament: '76.2 mm L-11 → F-32 → ZiS-5 전차포',
    crewCount: 5,
    engineType: 'DIESEL',
    enginePowerHp: 600,
    introducedYear: 1939,
    description: '1941년 독일군 대전차포 대부분을 튕겨낸 중전차. 기동성과 변속기 신뢰성이 약점이었다.',
  },
  {
    polity: USSR,
    name: 'IS-2 중전차',
    vehicleType: 'TANK',
    manufacturer: '첼랴빈스크 키로프 공장',
    armament: '122 mm D-25T 전차포',
    crewCount: 4,
    engineType: 'DIESEL',
    introducedYear: 1944,
    description: '122 mm 주포를 얹은 돌파용 중전차. 1944–45년 독일 방어선 돌파와 베를린 공방에 투입됐다.',
  },
]

const AIRCRAFT: AircraftSeed[] = [
  {
    polity: NAZI_GERMANY,
    name: 'Bf 109',
    aircraftType: 'FIGHTER',
    manufacturer: '메서슈미트',
    crewCount: 1,
    engineCount: 1,
    firstFlightYear: 1935,
    introducedYear: 1937,
    retiredYear: 1945,
    description: '독일 공군의 주력 단발 전투기. 동부전선의 고득점 에이스 대부분이 이 기체를 탔다.',
  },
  {
    polity: NAZI_GERMANY,
    name: 'Fw 190',
    aircraftType: 'FIGHTER',
    manufacturer: '포케불프',
    crewCount: 1,
    engineCount: 1,
    firstFlightYear: 1939,
    introducedYear: 1941,
    retiredYear: 1945,
    description: '공랭 엔진의 튼튼한 전투기. 동부전선에서는 지상 공격형(F형)이 Ju 87을 대신했다.',
  },
  {
    polity: NAZI_GERMANY,
    name: 'Ju 87 슈투카',
    aircraftType: 'BOMBER',
    manufacturer: '융커스',
    crewCount: 2,
    engineCount: 1,
    firstFlightYear: 1935,
    introducedYear: 1937,
    retiredYear: 1945,
    features: '급강하 폭격기',
    description: '전격전의 상징이 된 급강하 폭격기. 37 mm 기관포를 단 G형은 대전차 공격에 쓰였다.',
  },
  {
    polity: NAZI_GERMANY,
    name: 'He 111',
    aircraftType: 'BOMBER',
    manufacturer: '하인켈',
    crewCount: 5,
    engineCount: 2,
    firstFlightYear: 1935,
    introducedYear: 1936,
    retiredYear: 1945,
    description: '독일 공군의 주력 쌍발 중형 폭격기. 스탈린그라드 포위망 공중 보급에도 동원됐다.',
  },
  {
    polity: USSR,
    name: 'I-16',
    aircraftType: 'FIGHTER',
    manufacturer: '폴리카르포프 설계국',
    crewCount: 1,
    engineCount: 1,
    firstFlightYear: 1933,
    introducedYear: 1934,
    description: '세계 최초의 실용 저익 단엽·접이식 착륙장치 전투기. 1941년 개전 때 소련 전투기의 다수였다.',
  },
  {
    polity: USSR,
    name: 'MiG-3',
    aircraftType: 'FIGHTER',
    manufacturer: '미코얀-구레비치 설계국',
    crewCount: 1,
    engineCount: 1,
    firstFlightYear: 1940,
    introducedYear: 1941,
    description: '고고도 요격용 전투기. 저고도 공중전이 많았던 동부전선에서는 장점을 살리지 못했다.',
  },
  {
    polity: USSR,
    name: 'Yak-1',
    aircraftType: 'FIGHTER',
    manufacturer: '야코블레프 설계국',
    crewCount: 1,
    engineCount: 1,
    firstFlightYear: 1940,
    introducedYear: 1941,
    description: '야코블레프 계열 전투기의 시작. Yak-7·Yak-9·Yak-3로 이어졌다.',
  },
  {
    polity: USSR,
    name: 'Il-2 슈투르모비크',
    aircraftType: 'BOMBER',
    manufacturer: '일류신 설계국',
    engineCount: 1,
    firstFlightYear: 1939,
    introducedYear: 1941,
    features: '장갑 지상 공격기',
    description: '조종석과 엔진을 장갑 욕조로 감싼 지상 공격기. 역사상 가장 많이 생산된 군용기다.',
  },
  {
    polity: USSR,
    name: 'Pe-2',
    aircraftType: 'BOMBER',
    manufacturer: '페트랴코프 설계국',
    crewCount: 3,
    engineCount: 2,
    firstFlightYear: 1939,
    introducedYear: 1941,
    features: '쌍발 급강하 폭격기',
    description: '본래 고고도 전투기로 설계했다가 급강하 폭격기로 바꾼 기체. 소련 전술 폭격의 주력이었다.',
  },
]

export async function seedEasternFrontWeaponCatalog(prisma: PrismaService): Promise<void> {
  console.log('\n🛡️  병기·장비 카탈로그(독소전 주요 장비) 시딩 시작...')

  const polityIds = new Map<Polity, string>()
  for (const name of [NAZI_GERMANY, USSR] as const) {
    const hc = await prisma.historicalCountry.findFirst({ where: { name }, select: { id: true } })
    if (hc) polityIds.set(name, hc.id)
    else console.warn(`  ⚠️  역사 국가를 찾을 수 없음: ${name} — 이 운용국 장비는 건너뜀`)
  }

  let created = 0
  let skipped = 0

  for (const weaponSeed of WEAPONS) {
    const historicalCountryId = polityIds.get(weaponSeed.polity)
    if (!historicalCountryId) continue
    const exists = await prisma.weapon.findFirst({
      where: { name: weaponSeed.name, historicalCountryId },
      select: { id: true },
    })
    if (exists) {
      skipped++
      continue
    }
    await prisma.weapon.create({
      data: {
        name: weaponSeed.name,
        weaponType: weaponSeed.weaponType,
        caliberMm: weaponSeed.caliberMm,
        weightKg: weaponSeed.weightKg,
        introducedYear: weaponSeed.introducedYear,
        retiredYear: weaponSeed.retiredYear,
        historicalCountryId,
        descriptions: {
          create: { title: '개요', content: weaponSeed.overview, displayOrder: 0 },
        },
      },
    })
    created++
  }

  for (const vehicleSeed of VEHICLES) {
    const historicalCountryId = polityIds.get(vehicleSeed.polity)
    if (!historicalCountryId) continue
    const exists = await prisma.groundVehicle.findFirst({
      where: { name: vehicleSeed.name, historicalCountryId },
      select: { id: true },
    })
    if (exists) {
      skipped++
      continue
    }
    const { polity: _polity, ...data } = vehicleSeed
    await prisma.groundVehicle.create({
      data: {
        ...data,
        status: vehicleSeed.retiredYear ? 'RETIRED' : undefined,
        historicalCountryId,
      },
    })
    created++
  }

  for (const aircraftSeed of AIRCRAFT) {
    const historicalCountryId = polityIds.get(aircraftSeed.polity)
    if (!historicalCountryId) continue
    const exists = await prisma.aircraft.findFirst({
      where: { name: aircraftSeed.name, historicalCountryId },
      select: { id: true },
    })
    if (exists) {
      skipped++
      continue
    }
    const { polity: _polity, ...data } = aircraftSeed
    await prisma.aircraft.create({
      data: {
        ...data,
        engineType: 'PISTON',
        status: aircraftSeed.retiredYear ? 'RETIRED' : undefined,
        historicalCountryId,
      },
    })
    created++
  }

  console.log(`  ✅ 병기·장비 ${created}종 등록, ${skipped}종 이미 있어 건너뜀`)
}
