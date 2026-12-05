import { Body, Controller, Post, UseGuards } from '@nestjs/common'
import { AuthGuard } from '@nestjs/passport'
import { ApiTags } from '@nestjs/swagger'

import { getActorAccountId } from '../../shared/actor-context'
import { AiResourceDepositAssistService } from '../application/ai-resource-deposit-assist.service'
import type {
  ResourceDepositFormAssistRequestDto,
  ResourceDepositFormAssistResponseDto,
} from '../domain/ai-resource-deposit.types'

/** 자원 매장지 등록 AI 도우미 — ai.controller와 같은 /ai 경로, 파일만 분리 */
@ApiTags('ai')
@Controller('ai')
@UseGuards(AuthGuard('jwt'))
export class AiResourceDepositController {
  constructor(
    private readonly resourceDepositAssist: AiResourceDepositAssistService,
  ) {}

  @Post('assist/resource-deposit-form')
  async assistResourceDepositForm(
    @Body() body: ResourceDepositFormAssistRequestDto,
  ): Promise<ResourceDepositFormAssistResponseDto> {
    return this.resourceDepositAssist.assistResourceDepositForm(
      body,
      getActorAccountId(),
    )
  }
}
