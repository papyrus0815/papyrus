import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common'
import { ApiTags } from '@nestjs/swagger'
import { AuthGuard } from '@nestjs/passport'
import { Prisma } from '@prisma/client'
import { PrismaService } from '@prisma/prisma.service'

function toJsonInput(
  value: Record<string, unknown> | null | undefined,
): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  return value == null
    ? Prisma.JsonNull
    : (value as Prisma.InputJsonValue)
}

export type ResourceDepositType =
  | 'COALFIELD'
  | 'OILFIELD'
  | 'GASFIELD'
  | 'MINE'
  | 'OTHER'

export type ResourceDepositStatus = 'DEVELOPING' | 'ACTIVE' | 'CLOSED'

const DEPOSIT_TYPES: ReadonlySet<string> = new Set([
  'COALFIELD',
  'OILFIELD',
  'GASFIELD',
  'MINE',
  'OTHER',
])
const DEPOSIT_STATUSES: ReadonlySet<string> = new Set([
  'DEVELOPING',
  'ACTIVE',
  'CLOSED',
])

export type ResourceDepositResourceDto = {
  resourceId: string
  name: string
  isPrimary: boolean
}

export type ResourceDepositResponseDto = {
  id: string
  countryId: string
  historicalCountryId: string | null
  historicalCountryName: string | null
  parentId: string | null
  parentName: string | null
  type: ResourceDepositType
  name: string
  localName: string | null
  region: string | null
  latitude: number | null
  longitude: number | null
  isOffshore: boolean
  areaSqKm: number | null
  status: ResourceDepositStatus | null
  discoveredYear: number | null
  productionStartYear: number | null
  productionEndYear: number | null
  reserves: string | null
  production: string | null
  operatorName: string | null
  description: string | null
  resources: ResourceDepositResourceDto[]
  attributes: Record<string, unknown> | null
  createdAt: string
  updatedAt: string
}

export type ResourceDepositResourceInput = {
  resourceId: string
  isPrimary?: boolean
}

export type CreateResourceDepositDto = {
  countryId: string
  historicalCountryId?: string | null
  parentId?: string | null
  type: ResourceDepositType
  name: string
  localName?: string | null
  region?: string | null
  latitude?: number | null
  longitude?: number | null
  isOffshore?: boolean
  areaSqKm?: number | null
  status?: ResourceDepositStatus | null
  discoveredYear?: number | null
  productionStartYear?: number | null
  productionEndYear?: number | null
  reserves?: string | null
  production?: string | null
  operatorName?: string | null
  description?: string | null
  /** 넘기면 연결 자원을 통째로 바꾼다 */
  resources?: ResourceDepositResourceInput[]
  attributes?: Record<string, unknown> | null
}

export type UpdateResourceDepositDto = Partial<
  Omit<CreateResourceDepositDto, 'countryId'>
>

const DEPOSIT_INCLUDE = {
  historicalCountry: { select: { name: true } },
  parent: { select: { name: true } },
  resources: {
    include: { resource: { select: { name: true } } },
    orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
  },
} satisfies Prisma.ResourceDepositInclude

type DepositRow = Prisma.ResourceDepositGetPayload<{
  include: typeof DEPOSIT_INCLUDE
}>

function toResponse(row: DepositRow): ResourceDepositResponseDto {
  return {
    id: row.id,
    countryId: row.countryId,
    historicalCountryId: row.historicalCountryId,
    historicalCountryName: row.historicalCountry?.name ?? null,
    parentId: row.parentId,
    parentName: row.parent?.name ?? null,
    type: row.type as ResourceDepositType,
    name: row.name,
    localName: row.localName,
    region: row.region,
    latitude: row.latitude == null ? null : Number(row.latitude),
    longitude: row.longitude == null ? null : Number(row.longitude),
    isOffshore: row.isOffshore,
    areaSqKm: row.areaSqKm == null ? null : Number(row.areaSqKm),
    status: (row.status as ResourceDepositStatus | null) ?? null,
    discoveredYear: row.discoveredYear,
    productionStartYear: row.productionStartYear,
    productionEndYear: row.productionEndYear,
    reserves: row.reserves,
    production: row.production,
    operatorName: row.operatorName,
    description: row.description,
    resources: row.resources.map((link) => ({
      resourceId: link.resourceId,
      name: link.resource.name,
      isPrimary: link.isPrimary,
    })),
    attributes:
      row.attributes == null
        ? null
        : (row.attributes as Record<string, unknown>),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function assertYear(label: string, value: number | null | undefined) {
  if (value == null) return
  if (!Number.isInteger(value) || value < -9999 || value > 9999) {
    throw new BadRequestException(`${label}는 -9999 ~ 9999 사이의 정수여야 합니다`)
  }
}

/** 연결 자원 입력 정리 — 중복 제거, 주 자원은 하나만 */
function normalizeResources(
  input: ResourceDepositResourceInput[],
): ResourceDepositResourceInput[] {
  const seen = new Set<string>()
  const result: ResourceDepositResourceInput[] = []
  let primaryTaken = false
  for (const item of input) {
    if (!item?.resourceId || seen.has(item.resourceId)) continue
    seen.add(item.resourceId)
    const isPrimary = !!item.isPrimary && !primaryTaken
    if (isPrimary) primaryTaken = true
    result.push({ resourceId: item.resourceId, isPrimary })
  }
  return result
}

@ApiTags('resource-deposits')
@Controller('resource-deposits')
export class ResourceDepositController {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 자원 매장지 목록
   * GET /resource-deposits?countryId=xxx&type=COALFIELD
   */
  @Get()
  async list(
    @Query('countryId') countryId?: string,
    @Query('type') type?: ResourceDepositType,
  ): Promise<ResourceDepositResponseDto[]> {
    if (type && !DEPOSIT_TYPES.has(type)) {
      throw new BadRequestException('알 수 없는 매장지 유형입니다')
    }
    const rows = await this.prisma.resourceDeposit.findMany({
      where: {
        ...(countryId ? { countryId } : {}),
        ...(type ? { type } : {}),
      },
      include: DEPOSIT_INCLUDE,
      orderBy: [{ type: 'asc' }, { name: 'asc' }],
    })
    return rows.map(toResponse)
  }

  /** ID 단건 조회 */
  @Get(':id')
  async getById(@Param('id') id: string): Promise<ResourceDepositResponseDto> {
    const row = await this.prisma.resourceDeposit.findUnique({
      where: { id },
      include: DEPOSIT_INCLUDE,
    })
    if (!row) throw new NotFoundException('자원 매장지를 찾을 수 없습니다')
    return toResponse(row)
  }

  /** 등록 */
  @Post()
  @UseGuards(AuthGuard('jwt'))
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body() dto: CreateResourceDepositDto,
  ): Promise<ResourceDepositResponseDto> {
    this.validateScalars(dto)
    if (!dto.countryId) throw new BadRequestException('국가는 필수입니다')
    if (!dto.name?.trim()) throw new BadRequestException('명칭은 필수입니다')
    if (!dto.type) throw new BadRequestException('유형은 필수입니다')
    if (dto.parentId) {
      await this.assertParentInCountry(dto.parentId, dto.countryId)
    }
    const resources = normalizeResources(dto.resources ?? [])

    const row = await this.prisma.resourceDeposit.create({
      data: {
        countryId: dto.countryId,
        historicalCountryId: dto.historicalCountryId ?? null,
        parentId: dto.parentId ?? null,
        type: dto.type,
        name: dto.name.trim(),
        localName: dto.localName ?? null,
        region: dto.region ?? null,
        latitude: dto.latitude ?? null,
        longitude: dto.longitude ?? null,
        isOffshore: dto.isOffshore ?? false,
        areaSqKm: dto.areaSqKm ?? null,
        status: dto.status ?? null,
        discoveredYear: dto.discoveredYear ?? null,
        productionStartYear: dto.productionStartYear ?? null,
        productionEndYear: dto.productionEndYear ?? null,
        reserves: dto.reserves ?? null,
        production: dto.production ?? null,
        operatorName: dto.operatorName ?? null,
        description: dto.description ?? null,
        attributes: toJsonInput(dto.attributes),
        resources: { create: resources },
      },
      include: DEPOSIT_INCLUDE,
    })
    return toResponse(row)
  }

  /** 수정 */
  @Patch(':id')
  @UseGuards(AuthGuard('jwt'))
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateResourceDepositDto,
  ): Promise<ResourceDepositResponseDto> {
    const exists = await this.prisma.resourceDeposit.findUnique({
      where: { id },
    })
    if (!exists) throw new NotFoundException('자원 매장지를 찾을 수 없습니다')
    this.validateScalars(dto)
    if (dto.name !== undefined && !dto.name?.trim()) {
      throw new BadRequestException('명칭은 비울 수 없습니다')
    }
    if (dto.parentId) {
      if (dto.parentId === id) {
        throw new BadRequestException('자기 자신을 상위 매장지로 지정할 수 없습니다')
      }
      await this.assertParentInCountry(dto.parentId, exists.countryId)
      await this.assertNoCycle(id, dto.parentId)
    }

    const startYear =
      dto.productionStartYear !== undefined
        ? dto.productionStartYear
        : exists.productionStartYear
    const endYear =
      dto.productionEndYear !== undefined
        ? dto.productionEndYear
        : exists.productionEndYear
    if (startYear != null && endYear != null && endYear < startYear) {
      throw new BadRequestException('생산 종료 연도가 시작 연도보다 빠릅니다')
    }

    const data: Prisma.ResourceDepositUncheckedUpdateInput = {
      ...(dto.historicalCountryId !== undefined
        ? { historicalCountryId: dto.historicalCountryId }
        : {}),
      ...(dto.parentId !== undefined ? { parentId: dto.parentId } : {}),
      ...(dto.type !== undefined ? { type: dto.type } : {}),
      ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
      ...(dto.localName !== undefined ? { localName: dto.localName } : {}),
      ...(dto.region !== undefined ? { region: dto.region } : {}),
      ...(dto.latitude !== undefined ? { latitude: dto.latitude } : {}),
      ...(dto.longitude !== undefined ? { longitude: dto.longitude } : {}),
      ...(dto.isOffshore !== undefined ? { isOffshore: dto.isOffshore } : {}),
      ...(dto.areaSqKm !== undefined ? { areaSqKm: dto.areaSqKm } : {}),
      ...(dto.status !== undefined ? { status: dto.status } : {}),
      ...(dto.discoveredYear !== undefined
        ? { discoveredYear: dto.discoveredYear }
        : {}),
      ...(dto.productionStartYear !== undefined
        ? { productionStartYear: dto.productionStartYear }
        : {}),
      ...(dto.productionEndYear !== undefined
        ? { productionEndYear: dto.productionEndYear }
        : {}),
      ...(dto.reserves !== undefined ? { reserves: dto.reserves } : {}),
      ...(dto.production !== undefined ? { production: dto.production } : {}),
      ...(dto.operatorName !== undefined
        ? { operatorName: dto.operatorName }
        : {}),
      ...(dto.description !== undefined
        ? { description: dto.description }
        : {}),
      ...(dto.attributes !== undefined
        ? { attributes: toJsonInput(dto.attributes) }
        : {}),
    }

    const row = await this.prisma.$transaction(async (tx) => {
      if (dto.resources !== undefined) {
        await tx.resourceDepositResource.deleteMany({ where: { depositId: id } })
        const resources = normalizeResources(dto.resources)
        if (resources.length > 0) {
          await tx.resourceDepositResource.createMany({
            data: resources.map((item) => ({
              depositId: id,
              resourceId: item.resourceId,
              isPrimary: !!item.isPrimary,
            })),
          })
        }
      }
      return tx.resourceDeposit.update({
        where: { id },
        data,
        include: DEPOSIT_INCLUDE,
      })
    })
    return toResponse(row)
  }

  /** 삭제 — 하위 매장지는 남고 상위 연결만 풀린다 */
  @Delete(':id')
  @UseGuards(AuthGuard('jwt'))
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id') id: string): Promise<void> {
    const exists = await this.prisma.resourceDeposit.findUnique({
      where: { id },
    })
    if (!exists) throw new NotFoundException('자원 매장지를 찾을 수 없습니다')
    await this.prisma.resourceDeposit.delete({ where: { id } })
  }

  private validateScalars(dto: UpdateResourceDepositDto) {
    if (dto.type !== undefined && !DEPOSIT_TYPES.has(dto.type)) {
      throw new BadRequestException('알 수 없는 매장지 유형입니다')
    }
    if (dto.status != null && !DEPOSIT_STATUSES.has(dto.status)) {
      throw new BadRequestException('알 수 없는 운영 상태입니다')
    }
    assertYear('발견 연도', dto.discoveredYear)
    assertYear('생산 시작 연도', dto.productionStartYear)
    assertYear('생산 종료 연도', dto.productionEndYear)
    if (
      dto.productionStartYear != null &&
      dto.productionEndYear != null &&
      dto.productionEndYear < dto.productionStartYear
    ) {
      throw new BadRequestException('생산 종료 연도가 시작 연도보다 빠릅니다')
    }
    if (dto.areaSqKm != null && !(Number(dto.areaSqKm) >= 0)) {
      throw new BadRequestException('면적은 0 이상의 숫자여야 합니다')
    }
  }

  private async assertParentInCountry(parentId: string, countryId: string) {
    const parent = await this.prisma.resourceDeposit.findUnique({
      where: { id: parentId },
      select: { countryId: true },
    })
    if (!parent) throw new BadRequestException('상위 매장지를 찾을 수 없습니다')
    if (parent.countryId !== countryId) {
      throw new BadRequestException('상위 매장지는 같은 국가에 있어야 합니다')
    }
  }

  /** 새 상위에서 위로 올라가다 자기 자신을 만나면 순환 */
  private async assertNoCycle(id: string, parentId: string) {
    let cursor: string | null = parentId
    const visited = new Set<string>()
    while (cursor && !visited.has(cursor)) {
      if (cursor === id) {
        throw new BadRequestException('하위 매장지를 상위로 지정할 수 없습니다')
      }
      visited.add(cursor)
      const next: { parentId: string | null } | null =
        await this.prisma.resourceDeposit.findUnique({
          where: { id: cursor },
          select: { parentId: true },
        })
      cursor = next?.parentId ?? null
    }
  }
}
