import type { Era, GovernmentPositionType, Prisma } from '@prisma/client'

import { PrismaService } from '../prisma.service'

/**
 * 일본 제국 성(省)과 그 대신 — 내각제(1885.12.22) 각료 직위.
 *
 * 재임 등록의 직책 목록은 직위 정의(GovernmentPositionDefinition)에서 오는데, 일본 제국은 내각총리대신만
 * 있고 육군대신·해군대신 같은 각료 직위가 하나도 없어 고를 수 없었다. 부처 틀(web-admin
 * department-name-frames의 `jp-imperial`)과 같은 목록으로 성(부처)과 대신(직위)을 함께 만든다.
 *
 * - 성: AdministrationDepartment — 일본 제국(역사, 소속 축) + 현대 일본(표시 축) dual-fill.
 *   외무성처럼 이미 있는 성은 그대로 쓴다.
 * - 대신: 해당 성에 묶인 직위 정의 + 일본 제국·현대 일본 적용 범위(시대 창 = 대신이 있던 기간).
 *   궁내대신은 내각 밖(궁중·부중의 구별)이라 각료가 아닌 특별직으로 둔다.
 * - 날짜: 태음력 시절(1872년 이전)은 양력 환산이 갈리는 날짜라 연 단위로만 적는다.
 * - 대장성·문부성·외무성은 전후 일본국으로 이어지므로 폐지일을 두지 않는다.
 *
 * 멱등: 성은 (이름, 역사국가), 대신은 (직함, 성)으로 찾고 있으면 건너뛴다(UI 편집분을 덮어쓰지 않는다).
 */

const HISTORICAL_COUNTRY_NAME = '일본 제국'
const MODERN_COUNTRY_ISO = 'JP'
/** 내각 제도 발족 — 太政官制의 卿이 大臣이 된 날 */
const CABINET_SYSTEM_START: DatePart = { year: 1885, month: 12, day: 22 }
/** 일본 제국 적용 범위의 끝 — 일본국 헌법 시행 */
const EMPIRE_SCOPE_END_YEAR = 1947

interface DatePart {
  year: number
  month?: number
  day?: number
}

interface MinistrySeed {
  slot: string
  name: string
  nameLocal: string
  nameEn: string
  categoryName: string
  kind: 'MINISTRY' | 'ROYAL_HOUSEHOLD'
  established: DatePart
  abolished?: DatePart
  ministryDescription: string
  head: {
    title: string
    titleLocal: string
    titleEn: string
    positionType: GovernmentPositionType
    /** 대신이 있던 기간 — 비우면 내각 발족~성 폐지 */
    start?: DatePart
    end?: DatePart
    description: string
  }
}

const MINISTRIES: MinistrySeed[] = [
  {
    slot: 'foreign',
    name: '외무성',
    nameLocal: '外務省',
    nameEn: 'Ministry of Foreign Affairs',
    categoryName: '외교',
    kind: 'MINISTRY',
    established: { year: 1869 },
    ministryDescription: '1869년 태정관제 아래 설치된 외교 부처. 전후 일본국으로 이어진다.',
    head: {
      title: '외무대신',
      titleLocal: '外務大臣',
      titleEn: 'Minister for Foreign Affairs',
      positionType: 'CABINET_MINISTER',
      description: '외무성의 장. 1885년 내각제 발족과 함께 외무경(外務卿)이 외무대신이 되었다.',
    },
  },
  {
    slot: 'interior',
    name: '내무성',
    nameLocal: '內務省',
    nameEn: 'Home Ministry',
    categoryName: '행정·안전',
    kind: 'MINISTRY',
    established: { year: 1873, month: 11, day: 10 },
    abolished: { year: 1947, month: 12, day: 31 },
    ministryDescription:
      '1873년 오쿠보 도시미치가 세운 내정 부처. 지방행정·경찰·토목·선거를 맡은 최대 관청이었고 1947년 말 GHQ 지시로 해체되었다.',
    head: {
      title: '내무대신',
      titleLocal: '內務大臣',
      titleEn: 'Home Minister',
      positionType: 'CABINET_MINISTER',
      description: '내무성의 장. 경찰·지방행정을 쥐어 총리 다음가는 요직으로 꼽혔다.',
    },
  },
  {
    slot: 'finance',
    name: '대장성',
    nameLocal: '大藏省',
    nameEn: 'Ministry of Finance',
    categoryName: '재정·경제',
    kind: 'MINISTRY',
    established: { year: 1869 },
    ministryDescription: '1869년 설치된 재정 부처. 전후 일본국으로 이어져 2001년 재무성으로 개편되었다.',
    head: {
      title: '대장대신',
      titleLocal: '大藏大臣',
      titleEn: 'Minister of Finance',
      positionType: 'CABINET_MINISTER',
      description: '대장성의 장. 1885년 대장경(大藏卿)이 대장대신이 되었다.',
    },
  },
  {
    slot: 'army',
    name: '육군성',
    nameLocal: '陸軍省',
    nameEn: 'Ministry of the Army',
    categoryName: '국방',
    kind: 'MINISTRY',
    established: { year: 1872 },
    abolished: { year: 1945, month: 11, day: 30 },
    ministryDescription:
      '1872년 병부성이 육군성·해군성으로 나뉘며 생긴 군정 부처. 군령은 참모본부가 맡았다. 1945년 11월 30일 폐지되어 제1복원성으로 넘어갔다.',
    head: {
      title: '육군대신',
      titleLocal: '陸軍大臣',
      titleEn: 'Minister of the Army',
      positionType: 'CABINET_MINISTER',
      description:
        '육군성의 장. 1885년 육군경(陸軍卿)이 육군대신이 되었다. 현역 무관만 맡을 수 있게 한 군부대신 현역무관제(1900~13, 1936~) 때문에 육군이 내각 성립을 좌우하기도 했다.',
    },
  },
  {
    slot: 'navy',
    name: '해군성',
    nameLocal: '海軍省',
    nameEn: 'Ministry of the Navy',
    categoryName: '국방',
    kind: 'MINISTRY',
    established: { year: 1872 },
    abolished: { year: 1945, month: 11, day: 30 },
    ministryDescription:
      '1872년 병부성에서 갈라져 나온 해군 군정 부처. 군령은 군령부가 맡았다. 1945년 11월 30일 폐지되어 제2복원성으로 넘어갔다.',
    head: {
      title: '해군대신',
      titleLocal: '海軍大臣',
      titleEn: 'Minister of the Navy',
      positionType: 'CABINET_MINISTER',
      description: '해군성의 장. 1885년 해군경(海軍卿)이 해군대신이 되었다. 육군대신과 같이 현역무관제의 적용을 받았다.',
    },
  },
  {
    slot: 'justice',
    name: '사법성',
    nameLocal: '司法省',
    nameEn: 'Ministry of Justice',
    categoryName: '법무',
    kind: 'MINISTRY',
    established: { year: 1871 },
    abolished: { year: 1948, month: 2, day: 15 },
    ministryDescription: '1871년 설치된 사법 행정 부처. 1948년 2월 법무청으로 개편되었다.',
    head: {
      title: '사법대신',
      titleLocal: '司法大臣',
      titleEn: 'Minister of Justice',
      positionType: 'CABINET_MINISTER',
      description: '사법성의 장. 1885년 사법경(司法卿)이 사법대신이 되었다.',
    },
  },
  {
    slot: 'education',
    name: '문부성',
    nameLocal: '文部省',
    nameEn: 'Ministry of Education',
    categoryName: '교육',
    kind: 'MINISTRY',
    established: { year: 1871 },
    ministryDescription: '1871년 설치된 교육·학술 부처. 전후 일본국으로 이어져 2001년 문부과학성으로 개편되었다.',
    head: {
      title: '문부대신',
      titleLocal: '文部大臣',
      titleEn: 'Minister of Education',
      positionType: 'CABINET_MINISTER',
      description: '문부성의 장. 초대는 모리 아리노리(1885).',
    },
  },
  {
    slot: 'communications',
    name: '체신성',
    nameLocal: '遞信省',
    nameEn: 'Ministry of Communications',
    categoryName: '정보·통신',
    kind: 'MINISTRY',
    established: CABINET_SYSTEM_START,
    abolished: { year: 1943, month: 11, day: 1 },
    ministryDescription:
      '1885년 내각제와 함께 설치된 우편·전신·해운 부처. 1943년 11월 철도성과 합쳐 운수통신성이 되었다.',
    head: {
      title: '체신대신',
      titleLocal: '遞信大臣',
      titleEn: 'Minister of Communications',
      positionType: 'CABINET_MINISTER',
      description: '체신성의 장. 초대는 에노모토 다케아키(1885).',
    },
  },
  {
    slot: 'industry',
    name: '농상무성',
    nameLocal: '農商務省',
    nameEn: 'Ministry of Agriculture and Commerce',
    categoryName: '농림·해양',
    kind: 'MINISTRY',
    established: { year: 1881, month: 4, day: 7 },
    abolished: { year: 1925, month: 4, day: 1 },
    ministryDescription: '1881년 설치된 농업·상공업 부처. 1925년 4월 농림성과 상공성으로 나뉘었다.',
    head: {
      title: '농상무대신',
      titleLocal: '農商務大臣',
      titleEn: 'Minister of Agriculture and Commerce',
      positionType: 'CABINET_MINISTER',
      description: '농상무성의 장. 1885년 농상무경(農商務卿)이 농상무대신이 되었다.',
    },
  },
  {
    slot: 'colonial',
    name: '척무성',
    nameLocal: '拓務省',
    nameEn: 'Ministry of Colonial Affairs',
    categoryName: '기타',
    kind: 'MINISTRY',
    established: { year: 1929, month: 6, day: 10 },
    abolished: { year: 1942, month: 11, day: 1 },
    ministryDescription:
      '1929년 설치된 식민지 행정 부처. 조선·대만총독부 등의 사무를 감독했다. 1942년 11월 대동아성 설치로 폐지되었다.',
    head: {
      title: '척무대신',
      titleLocal: '拓務大臣',
      titleEn: 'Minister of Colonial Affairs',
      positionType: 'CABINET_MINISTER',
      description: '척무성의 장. 초대는 다나카 기이치 총리의 겸임(1929).',
    },
  },
  {
    slot: 'court',
    name: '궁내성',
    nameLocal: '宮內省',
    nameEn: 'Imperial Household Ministry',
    categoryName: '기타',
    kind: 'ROYAL_HOUSEHOLD',
    established: { year: 1869 },
    abolished: { year: 1947, month: 5, day: 3 },
    ministryDescription:
      '1869년 설치된 황실 사무 기관. 내각 밖에 두어 궁중과 정부(부중)를 구별했다. 1947년 5월 3일 궁내부로 축소되었다.',
    head: {
      title: '궁내대신',
      titleLocal: '宮內大臣',
      titleEn: 'Minister of the Imperial Household',
      positionType: 'SPECIAL_POSITION',
      end: { year: 1947, month: 5, day: 3 },
      description: '궁내성의 장. 각료가 아니라 내각 밖에서 천황을 보좌했다(궁중·부중의 구별).',
    },
  },
]

function precisionOf(part: DatePart): 'year' | 'month' | 'day' {
  return part.month == null ? 'year' : part.day == null ? 'month' : 'day'
}

function utcDate(part: DatePart): Date {
  return new Date(Date.UTC(part.year, (part.month ?? 1) - 1, part.day ?? 1))
}

function dateColumns(prefix: 'established' | 'abolished', part: DatePart | undefined): Record<string, unknown> {
  if (!part) return {}
  return {
    [`${prefix}Era`]: 'AD' as Era,
    [`${prefix}Year`]: part.year,
    [`${prefix}Month`]: part.month ?? null,
    [`${prefix}Day`]: part.day ?? null,
    [`${prefix}Precision`]: precisionOf(part),
    // 연 단위 날짜는 1월 1일로 찍히면 오해를 사니 정밀도가 일일 때만 채운다
    [`${prefix}Date`]: precisionOf(part) === 'day' ? utcDate(part) : null,
  }
}

/** 나중 날짜 — 대신이 생긴 날은 내각 발족과 성 설치 중 늦은 쪽 */
function laterOf(left: DatePart, right: DatePart): DatePart {
  return utcDate(left) >= utcDate(right) ? left : right
}

export async function seedJapanEmpireMinistries(prisma: PrismaService): Promise<void> {
  console.log('\n🏛️  일본 제국 성(省)·대신 시딩 시작...')

  const historicalCountry = await prisma.historicalCountry.findFirst({
    where: { name: HISTORICAL_COUNTRY_NAME },
    select: { id: true },
  })
  if (!historicalCountry) {
    console.warn(`  ⚠️  역사국가 없음: ${HISTORICAL_COUNTRY_NAME} — 건너뜀`)
    return
  }
  const modernCountry = await prisma.country.findFirst({
    where: { isoCode: MODERN_COUNTRY_ISO },
    select: { id: true },
  })
  const categories = await prisma.administrationDepartmentCategory.findMany({ select: { id: true, name: true } })
  const categoryIdByName = new Map(categories.map((category) => [category.name, category.id]))

  for (const seed of MINISTRIES) {
    const categoryId = categoryIdByName.get(seed.categoryName) ?? null

    // ── 성(부처) ──
    let departmentId: string
    const existingDepartment = await prisma.administrationDepartment.findFirst({
      where: { name: seed.name, historicalCountryId: historicalCountry.id },
      select: { id: true },
    })
    if (existingDepartment) {
      departmentId = existingDepartment.id
      console.log(`  ⏭️  성: ${seed.name}`)
    } else {
      const created = await prisma.administrationDepartment.create({
        data: {
          name: seed.name,
          kind: seed.kind,
          nameLocal: seed.nameLocal,
          nameEn: seed.nameEn,
          historicalCountryId: historicalCountry.id,
          countryId: modernCountry?.id ?? null,
          categoryId,
          description: seed.ministryDescription,
          ...dateColumns('established', seed.established),
          ...dateColumns('abolished', seed.abolished),
        } as Prisma.AdministrationDepartmentUncheckedCreateInput,
        select: { id: true },
      })
      departmentId = created.id
      console.log(`  ✅ 성: ${seed.name} (${seed.nameLocal})`)
    }

    // ── 대신(직위 정의) ──
    const head = seed.head
    const start = head.start ?? laterOf(CABINET_SYSTEM_START, seed.established)
    const end = head.end ?? seed.abolished
    let definitionId: string
    const existingDefinition = await prisma.governmentPositionDefinition.findFirst({
      where: { title: head.title, administrationDepartmentId: departmentId },
      select: { id: true },
    })
    if (existingDefinition) {
      definitionId = existingDefinition.id
      console.log(`  ⏭️  대신: ${head.title}`)
    } else {
      const created = await prisma.governmentPositionDefinition.create({
        data: {
          title: head.title,
          titleLocal: head.titleLocal,
          titleEn: head.titleEn,
          positionType: head.positionType,
          description: head.description,
          isMonarchical: false,
          categoryId,
          administrationDepartmentId: departmentId,
          establishedDate: utcDate(start),
          abolishedDate: end && precisionOf(end) === 'day' ? utcDate(end) : null,
        },
        select: { id: true },
      })
      definitionId = created.id
      console.log(`  ✅ 대신: ${head.title} (${head.titleLocal})`)
    }

    // ── 적용 범위 — 역사 우선 + 현대 dual-fill (레포 규약) ──
    const scopeEndYear = Math.min(end?.year ?? EMPIRE_SCOPE_END_YEAR, EMPIRE_SCOPE_END_YEAR)
    const scopeTargets: Array<{ countryId: string | null; historicalCountryId: string | null; label: string }> = [
      { countryId: null, historicalCountryId: historicalCountry.id, label: HISTORICAL_COUNTRY_NAME },
      ...(modernCountry ? [{ countryId: modernCountry.id, historicalCountryId: null, label: '일본(현대)' }] : []),
    ]
    for (const target of scopeTargets) {
      const exists = await prisma.governmentPositionDefinitionScope.findFirst({
        where: { definitionId, countryId: target.countryId, historicalCountryId: target.historicalCountryId },
        select: { id: true },
      })
      if (exists) continue
      await prisma.governmentPositionDefinitionScope.create({
        data: {
          definitionId,
          countryId: target.countryId,
          historicalCountryId: target.historicalCountryId,
          localTitle: head.titleLocal,
          startEra: 'AD' as Era,
          startYear: start.year,
          endEra: 'AD' as Era,
          endYear: scopeEndYear,
          note: `일본 제국 ${seed.name}의 장`,
        },
      })
      console.log(`    ✅ 적용 범위: ${head.title} → ${target.label} (${start.year}~${scopeEndYear})`)
    }
  }

  console.log('✅ 일본 제국 성(省)·대신 시딩 완료\n')
}
