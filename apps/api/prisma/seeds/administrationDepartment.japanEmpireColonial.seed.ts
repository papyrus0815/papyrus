import type { Era, GovernmentPositionType, Prisma } from '@prisma/client'

import { PrismaService } from '../prisma.service'

/**
 * 일본 제국의 식민 통치 기구 — 통감부·조선총독부·대만총독부와 그 장(통감·조선총독·정무총감·대만총독).
 *
 * 재임 등록에서 조선총독·정무총감을 고를 직위 정의도, 소속 기관(총독부)도 없어 등록할 수 없었다.
 *
 * - 기관: AdministrationDepartment(kind COLONIAL_GOVERNMENT). 소속(역사 축)은 일본 제국 — 일본 정부가 세운
 *   기관이다(대한제국은 1910년에 끝나 총독부 시기와 겹치지 않는다). 현대 국가(표시 축)는 통치 대상 지역
 *   (한국·대만)으로 둬 그 나라 화면의 부처 목록·재임 등록에서 보이게 한다.
 * - 직위: 각 기관에 묶은 직위 정의 + 적용 범위. 일본 제국 + 현대 일본·대상 지역 모두 — 일본사·한국사 어느
 *   쪽에서 재임을 등록해도 목록에 나온다. 통감은 대한제국 쪽에서도 등록하니 대한제국 범위를 더한다.
 * - 유형: 총독·통감은 화면의 '총독' 빠른 보직과 같은 LOCAL_GOVERNMENT, 정무총감은 각료·차관이 아닌 총독부
 *   2인자라 SPECIAL_POSITION.
 * - 날짜는 자료마다 갈리는 것(대만총독부 설치일, 1945년 접수일)은 연·월 단위로만 적는다.
 *
 * 멱등: 기관은 (이름, 역사국가), 직위는 (직함, 기관)으로 찾고 있으면 건너뛴다(UI 편집분을 덮어쓰지 않는다).
 */

const EMPIRE_NAME = '일본 제국'

interface DatePart {
  year: number
  month?: number
  day?: number
}

interface PositionSeed {
  title: string
  titleLocal: string
  titleEn: string
  positionType: GovernmentPositionType
  /** 비우면 기관 존속 기간 */
  start?: DatePart
  end?: DatePart
  description: string
}

interface ColonialSeed {
  name: string
  nameLocal: string
  nameEn: string
  /** 현대 국가(표시 축) — 통치 대상 지역 */
  regionIso: string
  /** 직위 적용 범위에 더할 역사국가(일본 제국 외) */
  extraScopeHistoricalNames?: string[]
  established: DatePart
  abolished: DatePart
  description: string
  positions: PositionSeed[]
}

const COLONIAL_GOVERNMENTS: ColonialSeed[] = [
  {
    name: '통감부',
    nameLocal: '統監府',
    nameEn: 'Residency-General of Korea',
    regionIso: 'KR',
    extraScopeHistoricalNames: ['대한제국'],
    established: { year: 1906, month: 2, day: 1 },
    abolished: { year: 1910, month: 10, day: 1 },
    description:
      '을사늑약(1905)에 따라 한성에 설치된 일본의 대한제국 감독 기관. 외교권을 대행하고 내정에 간섭했다. ' +
      '1910년 10월 1일 조선총독부로 바뀌었다.',
    positions: [
      {
        title: '통감',
        titleLocal: '統監',
        titleEn: 'Resident-General of Korea',
        positionType: 'LOCAL_GOVERNMENT',
        description: '통감부의 장. 초대 이토 히로부미(1906~09), 소네 아라스케, 데라우치 마사타케(1910)로 이어졌다.',
      },
    ],
  },
  {
    name: '조선총독부',
    nameLocal: '朝鮮總督府',
    nameEn: 'Government-General of Korea',
    regionIso: 'KR',
    established: { year: 1910, month: 10, day: 1 },
    abolished: { year: 1945, month: 9 },
    description:
      '한국 병합(1910) 뒤 설치된 일본의 조선 통치 기구. 총독이 행정·입법·사법·군 통수권을 아울렀다. ' +
      '1945년 9월 미군의 접수로 기능을 잃었다.',
    positions: [
      {
        title: '조선총독',
        titleLocal: '朝鮮總督',
        titleEn: 'Governor-General of Korea',
        positionType: 'LOCAL_GOVERNMENT',
        description:
          '조선총독부의 장. 천황 직속으로 현역 육해군 대장 가운데 임명했다(1919년 관제 개정으로 문관 임용 길이 열렸지만 실제 문관 총독은 없었다). ' +
          '초대 데라우치 마사타케, 마지막 아베 노부유키.',
      },
      {
        title: '정무총감',
        titleLocal: '政務總監',
        titleEn: 'Director-General of Political Affairs',
        positionType: 'SPECIAL_POSITION',
        description: '조선총독부의 2인자로 총독을 보좌해 행정 실무를 총괄했다. 초대 야마가타 이사부로, 마지막 엔도 류사쿠.',
      },
    ],
  },
  {
    name: '대만총독부',
    nameLocal: '臺灣總督府',
    nameEn: 'Government-General of Taiwan',
    regionIso: 'TW',
    established: { year: 1895, month: 5 },
    abolished: { year: 1945, month: 10, day: 25 },
    description:
      '시모노세키 조약(1895)으로 대만을 할양받은 뒤 설치된 일본의 대만 통치 기구. 1945년 10월 25일 중화민국에 접수되었다.',
    positions: [
      {
        title: '대만총독',
        titleLocal: '臺灣總督',
        titleEn: 'Governor-General of Taiwan',
        positionType: 'LOCAL_GOVERNMENT',
        description: '대만총독부의 장. 초대 가바야마 스케노리, 마지막 안도 리키치.',
      },
    ],
  },
]

function precisionOf(part: DatePart): 'year' | 'month' | 'day' {
  return part.month == null ? 'year' : part.day == null ? 'month' : 'day'
}

function utcDate(part: DatePart): Date {
  return new Date(Date.UTC(part.year, (part.month ?? 1) - 1, part.day ?? 1))
}

function dateColumns(prefix: 'established' | 'abolished', part: DatePart): Record<string, unknown> {
  return {
    [`${prefix}Era`]: 'AD' as Era,
    [`${prefix}Year`]: part.year,
    [`${prefix}Month`]: part.month ?? null,
    [`${prefix}Day`]: part.day ?? null,
    [`${prefix}Precision`]: precisionOf(part),
    // 일 단위가 아니면 1일로 찍힌 날짜가 오해를 사니 비운다
    [`${prefix}Date`]: precisionOf(part) === 'day' ? utcDate(part) : null,
  }
}

function dayDateOrNull(part: DatePart): Date | null {
  return precisionOf(part) === 'day' ? utcDate(part) : null
}

export async function seedJapanEmpireColonialGovernments(prisma: PrismaService): Promise<void> {
  console.log('\n🏛️  일본 제국 식민 통치 기구(통감부·조선총독부·대만총독부) 시딩 시작...')

  const empire = await prisma.historicalCountry.findFirst({ where: { name: EMPIRE_NAME }, select: { id: true } })
  if (!empire) {
    console.warn(`  ⚠️  역사국가 없음: ${EMPIRE_NAME} — 건너뜀`)
    return
  }
  const japan = await prisma.country.findFirst({ where: { isoCode: 'JP' }, select: { id: true, name: true } })
  const otherCategory = await prisma.administrationDepartmentCategory.findFirst({
    where: { name: '기타' },
    select: { id: true },
  })

  for (const seed of COLONIAL_GOVERNMENTS) {
    const region = await prisma.country.findFirst({ where: { isoCode: seed.regionIso }, select: { id: true, name: true } })

    // ── 기관 ──
    let departmentId: string
    const existingDepartment = await prisma.administrationDepartment.findFirst({
      where: { name: seed.name, historicalCountryId: empire.id },
      select: { id: true },
    })
    if (existingDepartment) {
      departmentId = existingDepartment.id
      console.log(`  ⏭️  기관: ${seed.name}`)
    } else {
      const created = await prisma.administrationDepartment.create({
        data: {
          name: seed.name,
          kind: 'COLONIAL_GOVERNMENT',
          nameLocal: seed.nameLocal,
          nameEn: seed.nameEn,
          historicalCountryId: empire.id,
          countryId: region?.id ?? japan?.id ?? null,
          categoryId: otherCategory?.id ?? null,
          description: seed.description,
          ...dateColumns('established', seed.established),
          ...dateColumns('abolished', seed.abolished),
        } as Prisma.AdministrationDepartmentUncheckedCreateInput,
        select: { id: true },
      })
      departmentId = created.id
      console.log(`  ✅ 기관: ${seed.name} (${seed.nameLocal}) → 표시 국가 ${region?.name ?? japan?.name ?? '없음'}`)
    }

    // 적용 범위 대상 — 일본 제국 + 더한 역사국가 + 현대 일본·대상 지역
    const extraHistorical = await prisma.historicalCountry.findMany({
      where: { name: { in: seed.extraScopeHistoricalNames ?? [] } },
      select: { id: true, name: true },
    })
    const scopeTargets: Array<{ countryId: string | null; historicalCountryId: string | null; label: string }> = [
      { countryId: null, historicalCountryId: empire.id, label: EMPIRE_NAME },
      ...extraHistorical.map((item) => ({ countryId: null, historicalCountryId: item.id, label: item.name })),
      ...[japan, region]
        .filter((item): item is { id: string; name: string } => Boolean(item))
        .map((item) => ({ countryId: item.id, historicalCountryId: null, label: `${item.name}(현대)` })),
    ]

    // ── 직위 ──
    for (const position of seed.positions) {
      const start = position.start ?? seed.established
      const end = position.end ?? seed.abolished
      let definitionId: string
      const existingDefinition = await prisma.governmentPositionDefinition.findFirst({
        where: { title: position.title, administrationDepartmentId: departmentId },
        select: { id: true },
      })
      if (existingDefinition) {
        definitionId = existingDefinition.id
        console.log(`  ⏭️  직위: ${position.title}`)
      } else {
        const created = await prisma.governmentPositionDefinition.create({
          data: {
            title: position.title,
            titleLocal: position.titleLocal,
            titleEn: position.titleEn,
            positionType: position.positionType,
            description: position.description,
            isMonarchical: false,
            categoryId: otherCategory?.id ?? null,
            administrationDepartmentId: departmentId,
            establishedDate: dayDateOrNull(start),
            abolishedDate: dayDateOrNull(end),
          },
          select: { id: true },
        })
        definitionId = created.id
        console.log(`  ✅ 직위: ${position.title} (${position.titleLocal})`)
      }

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
            localTitle: position.titleLocal,
            startEra: 'AD' as Era,
            startYear: start.year,
            endEra: 'AD' as Era,
            endYear: end.year,
            note: `일본 제국 ${seed.name}`,
          },
        })
        console.log(`    ✅ 적용 범위: ${position.title} → ${target.label} (${start.year}~${end.year})`)
      }
    }
  }

  console.log('✅ 일본 제국 식민 통치 기구 시딩 완료\n')
}
