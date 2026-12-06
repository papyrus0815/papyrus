import { Body, Controller, Post, UseGuards } from '@nestjs/common'
import { AuthGuard } from '@nestjs/passport'
import { ApiTags } from '@nestjs/swagger'

import { getActorAccountId } from '../../shared/actor-context'
import { AiEventSidesAssistService } from '../application/ai-event-sides-assist.service'
import type {
  EventSidesAssistRequestDto,
  EventSidesAssistResponseDto,
} from '../domain/ai-event-sides-assist.types'

/** 사건 상세 참여 탭 'AI로 진영 정리' — ai.controller와 같은 /ai 경로, 파일만 분리 */
@ApiTags('ai')
@Controller('ai')
@UseGuards(AuthGuard('jwt'))
export class AiEventSidesAssistController {
  constructor(private readonly eventSidesAssist: AiEventSidesAssistService) {}

  @Post('assist/event-sides')
  async assistEventSides(
    @Body() body: EventSidesAssistRequestDto,
  ): Promise<EventSidesAssistResponseDto> {
    return this.eventSidesAssist.assistEventSides(body, getActorAccountId())
  }
}
