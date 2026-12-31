import { Body, Controller, Post, UseGuards } from '@nestjs/common'
import { AuthGuard } from '@nestjs/passport'
import { ApiTags } from '@nestjs/swagger'

import { getActorAccountId } from '../../shared/actor-context'
import { AiEventWeaponsAssistService } from '../application/ai-event-weapons-assist.service'
import type {
  EventWeaponsAssistRequestDto,
  EventWeaponsAssistResponseDto,
} from '../domain/ai-event-weapons-assist.types'

/** 사건 상세 '쓰인 병기' AI 도우미 — POST /ai/assist/event-weapons */
@ApiTags('ai')
@Controller('ai')
@UseGuards(AuthGuard('jwt'))
export class AiEventWeaponsAssistController {
  constructor(
    private readonly eventWeaponsAssist: AiEventWeaponsAssistService,
  ) {}

  @Post('assist/event-weapons')
  async assistEventWeapons(
    @Body() body: EventWeaponsAssistRequestDto,
  ): Promise<EventWeaponsAssistResponseDto> {
    return this.eventWeaponsAssist.assistEventWeapons(
      body,
      getActorAccountId(),
    )
  }
}
