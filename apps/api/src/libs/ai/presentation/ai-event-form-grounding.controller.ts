import { Body, Controller, Post, UseGuards } from '@nestjs/common'
import { AuthGuard } from '@nestjs/passport'
import { ApiTags } from '@nestjs/swagger'

import { getActorAccountId } from '../../shared/actor-context'
import { AiEventFormGroundingService } from '../application/ai-event-form-grounding.service'
import type {
  EventFormGroundingRequestDto,
  EventFormGroundingResponseDto,
} from '../domain/ai-event-form-grounding.types'

/** 사건 등록 AI 초안의 아카이브 근거 — ai.controller와 같은 /ai 경로, 파일만 분리 */
@ApiTags('ai')
@Controller('ai')
@UseGuards(AuthGuard('jwt'))
export class AiEventFormGroundingController {
  constructor(private readonly grounding: AiEventFormGroundingService) {}

  @Post('assist/event-form-grounding')
  async findEventFormGrounding(
    @Body() body: EventFormGroundingRequestDto,
  ): Promise<EventFormGroundingResponseDto> {
    return this.grounding.findGrounding(body, getActorAccountId())
  }
}
