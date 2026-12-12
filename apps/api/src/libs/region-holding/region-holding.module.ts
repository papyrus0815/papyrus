import { Module } from '@nestjs/common'

import { PrismaModule } from '../shared/database'
import { RegionHoldingController } from './presentation/region-holding.controller'

/**
 * 권역 보유 기록 — 권역(장소 REGION) 경계를 한 번 그려 두고, 시기별 주인을 줄로 쌓는다.
 * 수장 지도의 영역 레이어가 이 기록으로 그해의 영역을 칠한다.
 */
@Module({
  imports: [PrismaModule],
  controllers: [RegionHoldingController],
})
export class RegionHoldingModule {}
