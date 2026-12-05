import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common'
import { ApiTags } from '@nestjs/swagger'
import { AuthGuard } from '@nestjs/passport'
import { PrismaService } from '@prisma/prisma.service'

export type ResourceResponseDto = {
  id: string
  name: string
  categoryId: string
  categoryName: string
}

export type EnsureResourceDto = {
  /** 자원명 (예: 석탄) — 이미 있으면 그 항목을 돌려준다 */
  name: string
  /** 새로 만들 때 넣을 분류명 (예: 에너지 자원) — 없으면 만든다 */
  categoryName?: string | null
}

const DEFAULT_CATEGORY_NAME = '기타 자원'

/**
 * 자원 사전 (ref_resource) — 석탄·석유·금 같은 전역 품목.
 * 매장지 등록 화면에서 고르고, 없으면 이름으로 바로 추가한다.
 */
@ApiTags('resources')
@Controller('resources')
export class ResourceController {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 자원 목록
   * GET /resources?q=석
   */
  @Get()
  async list(@Query('q') query?: string): Promise<ResourceResponseDto[]> {
    const keyword = query?.trim()
    const rows = await this.prisma.resource.findMany({
      where: keyword ? { name: { contains: keyword } } : {},
      include: { category: { select: { name: true } } },
      orderBy: { name: 'asc' },
      take: 200,
    })
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      categoryId: row.categoryId,
      categoryName: row.category.name,
    }))
  }

  /**
   * 이름으로 찾고, 없으면 만든다
   * POST /resources/ensure
   */
  @Post('ensure')
  @UseGuards(AuthGuard('jwt'))
  @HttpCode(HttpStatus.OK)
  async ensure(@Body() dto: EnsureResourceDto): Promise<ResourceResponseDto> {
    const name = dto.name?.trim()
    if (!name) throw new BadRequestException('자원명은 필수입니다')
    if (name.length > 100)
      throw new BadRequestException('자원명은 100자 이하여야 합니다')

    const existing = await this.prisma.resource.findUnique({
      where: { name },
      include: { category: { select: { name: true } } },
    })
    if (existing) {
      return {
        id: existing.id,
        name: existing.name,
        categoryId: existing.categoryId,
        categoryName: existing.category.name,
      }
    }

    const categoryName =
      dto.categoryName?.trim().slice(0, 50) || DEFAULT_CATEGORY_NAME
    const category = await this.prisma.resourceCategory.upsert({
      where: { name: categoryName },
      update: {},
      create: { name: categoryName },
    })
    const created = await this.prisma.resource.create({
      data: { name, categoryId: category.id },
    })
    return {
      id: created.id,
      name: created.name,
      categoryId: category.id,
      categoryName: category.name,
    }
  }
}
