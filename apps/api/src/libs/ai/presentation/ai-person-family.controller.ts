import { Body, Controller, Post, UseGuards } from '@nestjs/common'
import { AuthGuard } from '@nestjs/passport'
import { ApiTags } from '@nestjs/swagger'

import { getActorAccountId } from '../../shared/actor-context'
import { AiPersonFamilyService } from '../application/ai-person-family.service'
import type {
  PersonFamilyAssistRequestDto,
  PersonFamilyAssistResponseDto,
} from '../domain/ai-person-family.types'

/** 인물 상세 가족 관계 AI 찾기 — ai.controller와 같은 /ai 경로, 파일만 분리 */
@ApiTags('ai')
@Controller('ai')
@UseGuards(AuthGuard('jwt'))
export class AiPersonFamilyController {
  constructor(private readonly family: AiPersonFamilyService) {}

  @Post('assist/person-family')
  async findPersonFamily(
    @Body() body: PersonFamilyAssistRequestDto,
  ): Promise<PersonFamilyAssistResponseDto> {
    return this.family.findFamily(body, getActorAccountId())
  }
}
