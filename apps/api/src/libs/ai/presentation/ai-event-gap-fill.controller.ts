import { Body, Controller, Post, UseGuards } from '@nestjs/common'
import { AuthGuard } from '@nestjs/passport'
import { ApiTags } from '@nestjs/swagger'

import { getActorAccountId } from '../../shared/actor-context'
import { AiEventGapFillService } from '../application/ai-event-gap-fill.service'
import type {
  EventGapFillRequestDto,
  EventGapFillResponseDto,
} from '../domain/ai-event-gap-fill.types'

/** 사건 상세 'AI로 빈 칸 채우기' — ai.controller와 같은 /ai 경로, 파일만 분리 */
@ApiTags('ai')
@Controller('ai')
@UseGuards(AuthGuard('jwt'))
export class AiEventGapFillController {
  constructor(private readonly eventGapFill: AiEventGapFillService) {}

  @Post('assist/event-gap-fill')
  async fillEventGaps(
    @Body() body: EventGapFillRequestDto,
  ): Promise<EventGapFillResponseDto> {
    return this.eventGapFill.fillEventGaps(body, getActorAccountId())
  }
}
