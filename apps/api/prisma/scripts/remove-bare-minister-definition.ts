import * as dotenv from 'dotenv'
import * as path from 'path'

import { PrismaService } from '../prisma.service'

/**
 * 기관·나라 없는 맨 '장관'(CABINET_MINISTER) 직위 정의를 지운다.
 *
 * 이 정의는 어느 부처에도 묶이지 않은 채 AI 직위 목록에 올라, '관동장관'·'조선총독부 정무총감' 같은
 * 실제 직함이 범용 '장관'으로 등록되는 원인이 됐다(야마가타 이사부로, 2026-12-12). 각료를 직함만으로
 * 적는 그릇은 일반 정의 '각료'(isGeneric)가 맡으므로 맨 '장관'은 필요 없다.
 *
 * 안전장치: 재임·적용 범위·정체 수반 슬롯·조약 서명자 중 하나라도 이 정의를 쓰면 지우지 않고 알린다.
 *
 * 실행(레포 루트): npx tsx apps/api/prisma/scripts/remove-bare-minister-definition.ts
 */
async function main() {
  dotenv.config({ path: path.resolve(process.cwd(), '.env.development') })
  const prisma = new PrismaService({ useAdapter: true })
  try {
    const targets = await prisma.governmentPositionDefinition.findMany({
      where: {
        title: '장관',
        positionType: 'CABINET_MINISTER',
        isGeneric: false,
        administrationDepartmentId: null,
        militaryUnitId: null,
      },
      select: { id: true },
    })
    if (targets.length === 0) {
      console.log('⏭️  맨 장관 정의 없음 — 할 일 없음')
      return
    }

    for (const { id } of targets) {
      const [tenures, scopes, systems, signatories] = await Promise.all([
        prisma.governmentPositionTenure.count({
          where: { positionDefinitionId: id },
        }),
        prisma.governmentPositionDefinitionScope.count({
          where: { definitionId: id },
        }),
        prisma.politicalSystem.count({
          where: {
            OR: [
              { headOfStatePositionId: id },
              { headOfGovernmentPositionId: id },
              { commanderInChiefPositionId: id },
            ],
          },
        }),
        prisma.treatySignatory.count({ where: { positionDefinitionId: id } }),
      ])
      const usage = { tenures, scopes, systems, signatories }
      if (tenures + scopes + systems + signatories > 0) {
        console.log(`⚠️  ${id} 사용 중이라 남김:`, usage)
        continue
      }
      await prisma.governmentPositionDefinition.delete({ where: { id } })
      console.log(`🗑️  ${id} 삭제`)
    }
  } finally {
    await prisma.$disconnect()
  }
}

main()
  .then(() => console.log('\n✨ 맨 장관 정의 정리 완료\n'))
  .catch((error) => {
    console.error('\n❌ 정리 실패:', error)
    process.exit(1)
  })
