import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'

import { Public } from '../../shared/auth'
import {
  CreateWeaponDto,
  UpdateWeaponDto,
  type WeaponDetailDto,
  type WeaponKind,
  type WeaponListItemDto,
} from './weapon.dto'
import { isWeaponKind, WeaponService } from './weapon.service'

const parseKind = (kind: string): WeaponKind => {
  if (!isWeaponKind(kind)) throw new BadRequestException(`알 수 없는 병기 종류: ${kind}`)
  return kind
}

@ApiTags('weapons')
@Controller('weapons')
export class WeaponController {
  constructor(private readonly weaponService: WeaponService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: '병기·장비 카탈로그 — 보병화기·화포 / 지상차량 / 항공기 / 함선을 한 목록으로' })
  list(
    @Query('kind') kind?: string,
    @Query('q') search?: string,
    /** 현대 국가 id — 국가 상세 '개발 병기' */
    @Query('countryId') countryId?: string,
    /** 역사 국가 id — 역사 국가 상세 '개발 병기' */
    @Query('historicalCountryId') historicalCountryId?: string,
    /** 제조사(기업) id — 기업 상세 '생산 병기' */
    @Query('manufacturerCompanyId') manufacturerCompanyId?: string,
  ): Promise<WeaponListItemDto[]> {
    return this.weaponService.list({
      kind,
      search,
      countryId,
      historicalCountryId,
      manufacturerCompanyId,
    })
  }

  @Public()
  @Get(':kind/:id')
  @ApiOperation({ summary: '병기·장비 상세 — 제원과 투입된 사건 진영' })
  get(@Param('kind') kind: string, @Param('id') id: string): Promise<WeaponDetailDto> {
    return this.weaponService.getById(parseKind(kind), id)
  }

  @Post()
  @ApiOperation({ summary: '병기·장비 등록' })
  create(@Body() body: CreateWeaponDto): Promise<WeaponDetailDto> {
    return this.weaponService.create(body)
  }

  @Patch(':kind/:id')
  @ApiOperation({ summary: '병기·장비 수정' })
  update(
    @Param('kind') kind: string,
    @Param('id') id: string,
    @Body() body: UpdateWeaponDto,
  ): Promise<WeaponDetailDto> {
    return this.weaponService.update(parseKind(kind), id, body)
  }

  @Delete(':kind/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: '병기·장비 삭제 — 사건에 투입된 기록이 있으면 거부' })
  async remove(@Param('kind') kind: string, @Param('id') id: string): Promise<void> {
    await this.weaponService.remove(parseKind(kind), id)
  }
}
