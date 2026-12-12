import { Module } from '@nestjs/common'

import { DevWorklogController } from './dev-worklog.controller'
import { DevWorklogService } from './dev-worklog.service'

@Module({
  controllers: [DevWorklogController],
  providers: [DevWorklogService],
  exports: [DevWorklogService],
})
export class DevWorklogModule {}
