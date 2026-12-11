import { Module } from '@nestjs/common'
import { PrismaModule } from '../shared/database'
import { EthnicityController } from './presentation/ethnicity.controller'
import { EthnicityPresenceController } from './presentation/ethnicity-presence.controller'

@Module({
  imports: [PrismaModule],
  controllers: [EthnicityController, EthnicityPresenceController],
  exports: [],
})
export class EthnicityModule {}
