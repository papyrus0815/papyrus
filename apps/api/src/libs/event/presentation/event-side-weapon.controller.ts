import { Body, Controller, Get, Param, Put, Req, UseGuards } from '@nestjs/common'
import { AuthGuard } from '@nestjs/passport'
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger'

import {
  EventSideWeaponService,
  type SideWeaponView,
} from '../application/event-side-weapon.service'
import { SyncSideWeaponsDto } from './dto/side-weapon.dto'

interface AuthedRequest {
  user?: { id?: string; sub?: string }
}

const actorOf = (req: AuthedRequest) => req.user?.id ?? req.user?.sub ?? ''

@ApiTags('events')
@ApiBearerAuth()
@Controller('events')
@UseGuards(AuthGuard('jwt'))
export class EventSideWeaponController {
  constructor(private readonly service: EventSideWeaponService) {}

  @Get(':eventId/side-weapons')
  @ApiOperation({ summary: '사건의 모든 진영 투입 병기·장비 조회 — 진영 id를 키로 묶어 반환' })
  list(@Param('eventId') eventId: string): Promise<Record<string, SideWeaponView[]>> {
    return this.service.listByEvent(eventId)
  }

  /* 투입 병기 선택지는 병기 메뉴와 같은 마스터 GET /weapons (WeaponModule)를 쓴다 — 사건 쪽 사본 API는 없앴다 */

  @Put(':eventId/sides/:sideId/weapons')
  @ApiOperation({ summary: '진영 한 곳의 투입 병기·장비 목록 동기화' })
  sync(
    @Req() req: AuthedRequest,
    @Param('eventId') eventId: string,
    @Param('sideId') sideId: string,
    @Body() dto: SyncSideWeaponsDto,
  ): Promise<SideWeaponView[]> {
    return this.service.syncForSide(actorOf(req), eventId, sideId, dto.weapons)
  }
}
