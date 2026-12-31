import { Body, Controller, Post, UseGuards } from '@nestjs/common'
import { AuthGuard } from '@nestjs/passport'
import { ApiTags } from '@nestjs/swagger'

import { getActorAccountId } from '../../shared/actor-context'
import { AiEventCollectionPlanService } from '../application/ai-event-collection-plan.service'
import type {
  EventCollectionPlanRequestDto,
  EventCollectionPlanResponseDto,
} from '../domain/ai-event-collection-plan.types'

@ApiTags('ai')
@Controller('ai')
@UseGuards(AuthGuard('jwt'))
export class AiEventCollectionPlanController {
  constructor(
    private readonly collectionPlanService: AiEventCollectionPlanService,
  ) {}

  @Post('assist/event-collection-plan')
  async assistEventCollectionPlan(
    @Body() body: EventCollectionPlanRequestDto,
  ): Promise<EventCollectionPlanResponseDto> {
    return this.collectionPlanService.assistEventCollectionPlan(
      body,
      getActorAccountId(),
    )
  }
}
