import { Body, Controller, Post, UseGuards } from '@nestjs/common'
import { AuthGuard } from '@nestjs/passport'
import { ApiTags } from '@nestjs/swagger'

import { getActorAccountId } from '../../shared/actor-context'
import { AiCompanyAssistService } from '../application/ai-company-assist.service'
import type {
  CompanyFormAssistRequestDto,
  CompanyFormAssistResponseDto,
} from '../domain/ai-company.types'

/** 기업 등록·수정 AI 도우미 — ai.controller와 같은 /ai 경로, 파일만 분리 */
@ApiTags('ai')
@Controller('ai')
@UseGuards(AuthGuard('jwt'))
export class AiCompanyAssistController {
  constructor(private readonly companyAssist: AiCompanyAssistService) {}

  @Post('assist/company-form')
  async assistCompanyForm(
    @Body() body: CompanyFormAssistRequestDto,
  ): Promise<CompanyFormAssistResponseDto> {
    return this.companyAssist.assistCompanyForm(body, getActorAccountId())
  }
}
