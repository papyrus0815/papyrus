import { Body, Controller, Post, UseGuards } from '@nestjs/common'
import { AuthGuard } from '@nestjs/passport'
import { ApiTags } from '@nestjs/swagger'

import { getActorAccountId } from '../../shared/actor-context'
import { AiHistoricalTransitionService } from '../application/ai-historical-transition.service'
import type {
  HistoricalTransitionAssistRequestDto,
  HistoricalTransitionAssistResponseDto,
} from '../domain/ai-historical-transition.types'

/** 역사국가 상세 계승 AI 찾기 — ai.controller와 같은 /ai 경로, 파일만 분리 */
@ApiTags('ai')
@Controller('ai')
@UseGuards(AuthGuard('jwt'))
export class AiHistoricalTransitionController {
  constructor(private readonly transitions: AiHistoricalTransitionService) {}

  @Post('assist/historical-country-transitions')
  async findHistoricalCountryTransitions(
    @Body() body: HistoricalTransitionAssistRequestDto,
  ): Promise<HistoricalTransitionAssistResponseDto> {
    return this.transitions.findTransitions(body, getActorAccountId())
  }
}
