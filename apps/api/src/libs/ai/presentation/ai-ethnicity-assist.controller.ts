import { Body, Controller, Post, UseGuards } from '@nestjs/common'
import { AuthGuard } from '@nestjs/passport'
import { ApiTags } from '@nestjs/swagger'

import { getActorAccountId } from '../../shared/actor-context'
import { AiEthnicityAssistService } from '../application/ai-ethnicity-assist.service'
import type {
  EthnicityCountriesAssistRequestDto,
  EthnicityCountriesAssistResponseDto,
  EthnicityFormAssistRequestDto,
  EthnicityFormAssistResponseDto,
  EthnicityPresencesAssistRequestDto,
  EthnicityPresencesAssistResponseDto,
} from '../domain/ai-ethnicity-assist.types'

/** 민족 페이지 AI — 등록 폼 채우기 · 관련 국가 찾기 · 기원·이동 초안. ai.controller와 같은 /ai 경로, 파일만 분리 */
@ApiTags('ai')
@Controller('ai')
@UseGuards(AuthGuard('jwt'))
export class AiEthnicityAssistController {
  constructor(private readonly ethnicityAssist: AiEthnicityAssistService) {}

  @Post('assist/ethnicity-form')
  async assistEthnicityForm(
    @Body() body: EthnicityFormAssistRequestDto,
  ): Promise<EthnicityFormAssistResponseDto> {
    return this.ethnicityAssist.assistForm(body, getActorAccountId())
  }

  @Post('assist/ethnicity-countries')
  async findEthnicityCountries(
    @Body() body: EthnicityCountriesAssistRequestDto,
  ): Promise<EthnicityCountriesAssistResponseDto> {
    return this.ethnicityAssist.findCountries(body, getActorAccountId())
  }

  /** 기원지·거주지·이동·정착 초안 + 언어 계통·이후 — 저장은 화면에서 고른 것만 */
  @Post('assist/ethnicity-presences')
  async draftEthnicityPresences(
    @Body() body: EthnicityPresencesAssistRequestDto,
  ): Promise<EthnicityPresencesAssistResponseDto> {
    return this.ethnicityAssist.draftPresences(body, getActorAccountId())
  }
}
