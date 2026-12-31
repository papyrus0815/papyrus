import { Body, Controller, Post, UseGuards } from '@nestjs/common'
import { AuthGuard } from '@nestjs/passport'
import { ApiTags } from '@nestjs/swagger'

import { getActorAccountId } from '../../shared/actor-context'
import { AiPersonTenuresAssistService } from '../application/ai-person-tenures-assist.service'
import type {
  PersonTenuresAssistRequestDto,
  PersonTenuresAssistResponseDto,
} from '../domain/ai-person-tenures-assist.types'

/** 인물 상세 '지낸 자리' AI 찾기 — POST /ai/assist/person-tenures */
@ApiTags('ai')
@Controller('ai')
@UseGuards(AuthGuard('jwt'))
export class AiPersonTenuresAssistController {
  constructor(private readonly personTenures: AiPersonTenuresAssistService) {}

  @Post('assist/person-tenures')
  async findPersonTenures(
    @Body() body: PersonTenuresAssistRequestDto,
  ): Promise<PersonTenuresAssistResponseDto> {
    return this.personTenures.findTenures(body, getActorAccountId())
  }
}
