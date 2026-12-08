import { Body, Controller, Post, UseGuards } from '@nestjs/common'
import { AuthGuard } from '@nestjs/passport'
import { ApiTags } from '@nestjs/swagger'

import { getActorAccountId } from '../../shared/actor-context'
import { AiEventTerritoryAssistService } from '../application/ai-event-territory-assist.service'
import type {
  EventTerritoryAssistRequestDto,
  EventTerritoryAssistResponseDto,
} from '../domain/ai-event-territory-assist.types'

/** 사건 상세 참여 탭 'AI로 영토 이전 제안' — POST /ai/assist/event-territory */
@ApiTags('ai')
@Controller('ai')
@UseGuards(AuthGuard('jwt'))
export class AiEventTerritoryAssistController {
  constructor(
    private readonly eventTerritoryAssist: AiEventTerritoryAssistService,
  ) {}

  @Post('assist/event-territory')
  async assistEventTerritory(
    @Body() body: EventTerritoryAssistRequestDto,
  ): Promise<EventTerritoryAssistResponseDto> {
    return this.eventTerritoryAssist.assistEventTerritory(
      body,
      getActorAccountId(),
    )
  }
}
