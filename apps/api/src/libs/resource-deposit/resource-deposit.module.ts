import { Module } from '@nestjs/common'
import { PrismaModule } from '../shared/database'
import { ResourceDepositController } from './presentation/resource-deposit.controller'
import { ResourceController } from './presentation/resource.controller'

@Module({
  imports: [PrismaModule],
  controllers: [ResourceDepositController, ResourceController],
  exports: [],
})
export class ResourceDepositModule {}
