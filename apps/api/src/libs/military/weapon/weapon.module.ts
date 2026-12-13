import { Module } from '@nestjs/common'

import { WeaponController } from './weapon.controller'
import { WeaponService } from './weapon.service'

/** 병기·장비 카탈로그 — 군사(부대 편제)와 따로 둔다 */
@Module({
  controllers: [WeaponController],
  providers: [WeaponService],
  exports: [WeaponService],
})
export class WeaponModule {}
