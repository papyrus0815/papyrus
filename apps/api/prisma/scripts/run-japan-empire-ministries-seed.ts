import * as dotenv from 'dotenv'
import * as path from 'path'

import { PrismaService } from '../prisma.service'
import { seedJapanEmpireMinistries } from '../seeds/administrationDepartment.japanEmpireMinistries.seed'

/** 실행(레포 루트): npx ts-node apps/api/prisma/scripts/run-japan-empire-ministries-seed.ts */
async function main() {
  dotenv.config({ path: path.resolve(process.cwd(), '.env.development') })
  const prisma = new PrismaService({ useAdapter: true })
  try {
    await seedJapanEmpireMinistries(prisma)
  } finally {
    await prisma.$disconnect()
  }
}

main()
  .then(() => console.log('\n✨ 일본 제국 성(省)·대신 시드 완료\n'))
  .catch((error) => {
    console.error('\n❌ 시드 실패:', error)
    process.exit(1)
  })
