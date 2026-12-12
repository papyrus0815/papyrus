import { Body, Controller, Post, UseGuards } from '@nestjs/common'
import { AuthGuard } from '@nestjs/passport'
import { ApiTags } from '@nestjs/swagger'

import { getActorAccountId } from '../../shared/actor-context'
import { AiOrganizationAssistService } from '../application/ai-organization-assist.service'
import type {
  OrganizationFormAssistRequestDto,
  OrganizationFormAssistResponseDto,
} from '../domain/ai-organization.types'

/** 기구·협의체·조직 등록 AI 도우미 — ai.controller와 같은 /ai 경로, 파일만 분리 */
@ApiTags('ai')
@Controller('ai')
@UseGuards(AuthGuard('jwt'))
export class AiOrganizationAssistController {
  constructor(private readonly organizationAssist: AiOrganizationAssistService) {}

  @Post('assist/organization-form')
  async assistOrganizationForm(
    @Body() body: OrganizationFormAssistRequestDto,
  ): Promise<OrganizationFormAssistResponseDto> {
    return this.organizationAssist.assistOrganizationForm(body, getActorAccountId())
  }
}
