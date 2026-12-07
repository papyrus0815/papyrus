import { Body, Controller, Post, UseGuards } from '@nestjs/common'
import { AuthGuard } from '@nestjs/passport'
import { ApiTags } from '@nestjs/swagger'

import { getActorAccountId } from '../../shared/actor-context'
import { AiEventNarrativeComposeService } from '../application/ai-event-narrative-compose.service'
import type {
  EventNarrativeComposeRequestDto,
  EventNarrativeComposeResponseDto,
} from '../domain/ai-event-narrative-compose.types'

/** 사건 서술 AI(배경·전개·여파 한 번에) — ai.controller와 같은 /ai 경로, 파일만 분리 */
@ApiTags('ai')
@Controller('ai')
@UseGuards(AuthGuard('jwt'))
export class AiEventNarrativeComposeController {
  constructor(private readonly narrativeCompose: AiEventNarrativeComposeService) {}

  @Post('assist/event-narrative-compose')
  async composeEventNarrative(
    @Body() body: EventNarrativeComposeRequestDto,
  ): Promise<EventNarrativeComposeResponseDto> {
    return this.narrativeCompose.compose(body, getActorAccountId())
  }
}
