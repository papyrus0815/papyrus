import { Body, Controller, Post, UseGuards } from '@nestjs/common'
import { AuthGuard } from '@nestjs/passport'
import { ApiTags } from '@nestjs/swagger'

import { getActorAccountId } from '../../shared/actor-context'
import { AiParagraphReformatService } from '../application/ai-paragraph-reformat.service'
import type {
  EventParagraphReformatRequestDto,
  EventParagraphReformatResponseDto,
} from '../domain/ai-paragraph-reformat.types'

/** 사건 서술 단락 양식 바꾸기(요약+항목) — ai.controller와 같은 /ai 경로, 파일만 분리 */
@ApiTags('ai')
@Controller('ai')
@UseGuards(AuthGuard('jwt'))
export class AiParagraphReformatController {
  constructor(private readonly reformat: AiParagraphReformatService) {}

  @Post('assist/event-paragraph-reformat')
  async reformatEventParagraph(
    @Body() body: EventParagraphReformatRequestDto,
  ): Promise<EventParagraphReformatResponseDto> {
    return this.reformat.reformatParagraph(body, getActorAccountId())
  }
}
