/**
 * 사건 진영 '투입 병기' 기본 시드 — 독소전 주요 전투에 카탈로그 장비를 잇는다.
 *
 * 카탈로그(weaponCatalog.easternFront)만 있고 투입 기록이 0건이라, 병기 상세의 '투입 사건'과
 * 부대 상세의 투입 병기가 늘 비어 있었다. 이미 진영이 잡힌 사건에만 넣는다(진영을 새로 만들지 않는다).
 *
 * - 사건은 제목 + 시작 연도, 진영은 참가국(역사 국가)으로 찾는다. 못 찾으면 그 줄만 건너뛴다.
 * - 같은 진영에 같은 장비가 이미 있으면 건너뛴다(보존 모드).
 * - 수량은 널리 합의된 값만 적고(쿠르스크 판터 200대), 나머지는 역할만 적는다.
 */
import type { PrismaService } from '../prisma.service'

const NAZI_GERMANY = '나치 독일 (제3제국)'
const USSR = '소비에트 사회주의 공화국 연방'

type AssetKind = 'GROUND_VEHICLE' | 'AIRCRAFT'

interface DeploymentSeed {
  eventTitle: string
  eventStartYear: number
  sidePolity: typeof NAZI_GERMANY | typeof USSR
  kind: AssetKind
  assetName: string
  role: string
  quantity?: number
  note?: string
}

const KURSK = { eventTitle: '쿠르스크 전투', eventStartYear: 1943 }
const BAGRATION = { eventTitle: '바그라티온 작전', eventStartYear: 1944 }
const BARBAROSSA_CENTER = { eventTitle: '바르바로사 중부전선', eventStartYear: 1941 }

const DEPLOYMENTS: DeploymentSeed[] = [
  /* 쿠르스크(성채 작전) — 독일 신형 전차의 첫 대규모 투입 */
  {
    ...KURSK,
    sidePolity: NAZI_GERMANY,
    kind: 'GROUND_VEHICLE',
    assetName: 'Ⅴ호 전차 판터',
    role: '신형 전차 첫 실전',
    quantity: 200,
    note: '제10 판터 여단(제51·52 전차대대). 기계 고장이 잇따랐다',
  },
  { ...KURSK, sidePolity: NAZI_GERMANY, kind: 'GROUND_VEHICLE', assetName: 'Ⅵ호 전차 티거', role: '돌파 선봉 중전차' },
  { ...KURSK, sidePolity: NAZI_GERMANY, kind: 'GROUND_VEHICLE', assetName: 'Ⅳ호 전차', role: '주력 전차' },
  { ...KURSK, sidePolity: NAZI_GERMANY, kind: 'GROUND_VEHICLE', assetName: 'Ⅲ호 돌격포', role: '보병 지원 · 대전차' },
  { ...KURSK, sidePolity: NAZI_GERMANY, kind: 'AIRCRAFT', assetName: 'Ju 87 슈투카', role: '근접항공지원 · 대전차(G형)' },
  { ...KURSK, sidePolity: NAZI_GERMANY, kind: 'AIRCRAFT', assetName: 'Fw 190', role: '제공 · 지상 공격' },

  /* 바그라티온 — 중부집단군은 전차가 적고 돌격포가 대전차 주력이었다 */
  { ...BAGRATION, sidePolity: NAZI_GERMANY, kind: 'GROUND_VEHICLE', assetName: 'Ⅲ호 돌격포', role: '중부집단군 대전차 주력' },
  { ...BAGRATION, sidePolity: NAZI_GERMANY, kind: 'GROUND_VEHICLE', assetName: 'Ⅳ호 전차', role: '기동 예비' },

  /* 바르바로사 중부전선(1941) — 양측 */
  { ...BARBAROSSA_CENTER, sidePolity: NAZI_GERMANY, kind: 'GROUND_VEHICLE', assetName: 'Ⅲ호 전차', role: '주력 전차' },
  { ...BARBAROSSA_CENTER, sidePolity: NAZI_GERMANY, kind: 'GROUND_VEHICLE', assetName: 'Ⅳ호 전차', role: '화력 지원 전차' },
  { ...BARBAROSSA_CENTER, sidePolity: NAZI_GERMANY, kind: 'AIRCRAFT', assetName: 'Ju 87 슈투카', role: '근접항공지원' },
  { ...BARBAROSSA_CENTER, sidePolity: NAZI_GERMANY, kind: 'AIRCRAFT', assetName: 'Bf 109', role: '제공' },
  { ...BARBAROSSA_CENTER, sidePolity: NAZI_GERMANY, kind: 'AIRCRAFT', assetName: 'He 111', role: '중폭격' },
  { ...BARBAROSSA_CENTER, sidePolity: USSR, kind: 'GROUND_VEHICLE', assetName: 'T-26 경전차', role: '보병 지원 전차(가장 많이 보유)' },
  { ...BARBAROSSA_CENTER, sidePolity: USSR, kind: 'GROUND_VEHICLE', assetName: 'BT-7 쾌속전차', role: '기계화군단 주력' },
  { ...BARBAROSSA_CENTER, sidePolity: USSR, kind: 'GROUND_VEHICLE', assetName: 'T-34 중형전차', role: '신형 전차(소수 배치)' },
  { ...BARBAROSSA_CENTER, sidePolity: USSR, kind: 'GROUND_VEHICLE', assetName: 'KV-1 중전차', role: '신형 중전차(소수 배치)' },
  { ...BARBAROSSA_CENTER, sidePolity: USSR, kind: 'AIRCRAFT', assetName: 'I-16', role: '주력 전투기' },
  { ...BARBAROSSA_CENTER, sidePolity: USSR, kind: 'AIRCRAFT', assetName: 'MiG-3', role: '신형 고고도 전투기' },
]

export async function seedEasternFrontWeaponDeployments(prisma: PrismaService): Promise<void> {
  console.log('\n🎯 사건 진영 투입 병기(독소전 주요 전투) 시딩 시작...')

  const polityIds = new Map<string, string>()
  for (const name of [NAZI_GERMANY, USSR]) {
    const hc = await prisma.historicalCountry.findFirst({ where: { name }, select: { id: true } })
    if (hc) polityIds.set(name, hc.id)
  }

  let created = 0
  let skipped = 0
  let missing = 0
  for (const seed of DEPLOYMENTS) {
    const polityId = polityIds.get(seed.sidePolity)
    const event = await prisma.event.findFirst({
      where: { title: seed.eventTitle, startYear: seed.eventStartYear, deletedAt: null },
      select: { id: true },
    })
    const side =
      event && polityId
        ? await prisma.eventSide.findFirst({
            where: { eventId: event.id, participants: { some: { historicalCountryId: polityId } } },
            select: { id: true },
          })
        : null
    const assetWhere = { name: seed.assetName, historicalCountryId: polityId }
    const asset =
      seed.kind === 'GROUND_VEHICLE'
        ? await prisma.groundVehicle.findFirst({ where: assetWhere, select: { id: true } })
        : await prisma.aircraft.findFirst({ where: assetWhere, select: { id: true } })
    if (!side || !asset) {
      missing++
      console.warn(`  ⚠️  건너뜀(사건·진영·장비 없음): ${seed.eventTitle} / ${seed.sidePolity} / ${seed.assetName}`)
      continue
    }
    const assetLink = seed.kind === 'GROUND_VEHICLE' ? { groundVehicleId: asset.id } : { aircraftId: asset.id }
    const exists = await prisma.sideWeapon.findFirst({
      where: { sideId: side.id, ...assetLink },
      select: { id: true },
    })
    if (exists) {
      skipped++
      continue
    }
    const last = await prisma.sideWeapon.findFirst({
      where: { sideId: side.id },
      orderBy: { sortOrder: 'desc' },
      select: { sortOrder: true },
    })
    await prisma.sideWeapon.create({
      data: {
        sideId: side.id,
        ...assetLink,
        quantity: seed.quantity,
        role: seed.role,
        note: seed.note,
        sortOrder: (last?.sortOrder ?? -1) + 1,
      },
    })
    created++
  }
  console.log(`  ✓ 투입 병기 ${created}건 등록, ${skipped}건 이미 있어 건너뜀, ${missing}건 대상 없음`)
}
