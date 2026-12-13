import { Body, Controller, Post, UseGuards } from '@nestjs/common'
import { AuthGuard } from '@nestjs/passport'
import { ApiTags } from '@nestjs/swagger'

import { getActorAccountId } from '../../shared/actor-context'
import { AiEventCausalLinksService } from '../application/ai-event-causal-links.service'
import type {
  EventCausalLinksRequestDto,
  EventCausalLinksResponseDto,
} from '../domain/ai-event-causal-links.types'

/** 사건 상세 인과 도미노 'AI로 찾기'(원인 쪽·결과 쪽 사건) — ai.controller와 같은 /ai 경로, 파일만 분리 */
@ApiTags('ai')
@Controller('ai')
@UseGuards(AuthGuard('jwt'))
export class AiEventCausalLinksController {
  constructor(private readonly eventCausalLinks: AiEventCausalLinksService) {}

  @Post('assist/event-causal-links')
  async suggestCausalLinks(
    @Body() body: EventCausalLinksRequestDto,
  ): Promise<EventCausalLinksResponseDto> {
    return this.eventCausalLinks.suggestCausalLinks(body, getActorAccountId())
  }
}
