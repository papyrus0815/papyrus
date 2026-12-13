import { Body, Controller, Get, Param, Put, Req, UseGuards } from '@nestjs/common'
import { AuthGuard } from '@nestjs/passport'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import { Request } from 'express'

import { PersonDeathAgentService } from '../application/person-death-agent.service'
import {
  type PersonDeathAgentsResponse,
  SyncPersonDeathAgentsDto,
} from './dto/person-death-agent.dto'

interface AuthedUser {
  id?: string
  sub?: string
}

/**
 * 죽음에 관여한 쪽 — 피살자의 가해자(실행·배후·공모)와, 가해자가 관여한 죽음.
 * 연보와 같이 인증 필수(계정 스코프 기록).
 */
@ApiTags('persons')
@Controller('persons')
@UseGuards(AuthGuard('jwt'))
export class PersonDeathAgentController {
  constructor(private readonly deathAgentService: PersonDeathAgentService) {}

  @Get(':id/death-agents')
  @ApiOperation({ summary: '인물의 죽음에 관여한 쪽(asVictim)과 이 인물이 관여한 죽음(asAgent)' })
  list(@Param('id') id: string): Promise<PersonDeathAgentsResponse> {
    return this.deathAgentService.list(id)
  }

  @Put(':id/death-agents')
  @ApiOperation({ summary: '피살자의 가해자 목록 통째 교체 — 순서는 배열 순서' })
  sync(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: SyncPersonDeathAgentsDto,
  ): Promise<PersonDeathAgentsResponse> {
    const user = (req as Request & { user?: AuthedUser }).user
    return this.deathAgentService.sync(id, dto.agents, user?.id ?? user?.sub)
  }
}
