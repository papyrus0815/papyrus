import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
// eslint-disable-next-line @nx/enforce-module-boundaries
import { PrismaService } from '@prisma/prisma.service'

import {
  type CreateWeaponDto,
  type OperationalStatusDto,
  type UpdateWeaponDto,
  WEAPON_CATEGORY_VALUES,
  WEAPON_KINDS,
  WEAPON_SPEC_FIELDS,
  type WeaponDeploymentDto,
  type WeaponDetailDto,
  type WeaponKind,
  type WeaponListItemDto,
  type WeaponSpecs,
} from './weapon.dto'

/** kind → 분류 enum 칸 이름 */
const CATEGORY_FIELD: Record<WeaponKind, string> = {
  WEAPON: 'weaponType',
  GROUND_VEHICLE: 'vehicleType',
  AIRCRAFT: 'aircraftType',
  NAVAL_VESSEL: 'vesselType',
}

/** kind → SideWeapon 역참조 FK */
const SIDE_WEAPON_FK: Record<WeaponKind, string> = {
  WEAPON: 'weaponId',
  GROUND_VEHICLE: 'groundVehicleId',
  AIRCRAFT: 'aircraftId',
  NAVAL_VESSEL: 'navalVesselId',
}

/**
 * 화기(Weapon) 표에는 설명·이미지 칸이 없고 WeaponDescription 여러 건으로 붙는다.
 * 카탈로그의 '설명'은 이 제목의 설명 한 건에 담는다.
 */
const WEAPON_OVERVIEW_TITLE = '개요'

/** 자산 세 표(지상·항공·함선)에만 있는 글 칸 */
const ASSET_TEXT_FIELDS = ['armament', 'manufacturer', 'features', 'description', 'imageUrl'] as const

const COUNTRY_SELECT = {
  country: { select: { name: true, flagEmoji: true } },
  historicalCountry: { select: { name: true } },
  manufacturerCompany: { select: { organization: { select: { name: true } } } },
} as const

/** 사건 진영 투입 기록 한 건 (getById include 모양) */
interface DeploymentRow {
  id: string
  quantity: number | null
  lost: number | null
  role: string | null
  deployedUnit: { militaryUnit: { name: string } | null } | null
  side: {
    id: string
    name: string
    color: string | null
    event: {
      id: string
      title: string
      startYear: number | null
      startEra: string | null
      endYear: number | null
      endEra: string | null
    }
  }
}

/**
 * 네 표의 공통 행 모양 — 종류마다 있는 칸이 달라 선택 칸으로 둔다.
 * 분류·제원 칸은 이름이 종류마다 달라 색인으로 읽는다.
 */
interface WeaponRow {
  [field: string]: unknown
  id: string
  name: string
  countryId?: string | null
  historicalCountryId?: string | null
  manufacturerCompanyId?: string | null
  manufacturer?: string | null
  introducedYear?: number | null
  retiredYear?: number | null
  status?: string | null
  imageUrl?: string | null
  armament?: string | null
  features?: string | null
  description?: string | null
  createdAt: Date
  updatedAt: Date
  country?: { name: string; flagEmoji: string | null } | null
  historicalCountry?: { name: string } | null
  manufacturerCompany?: { organization: { name: string } | null } | null
  descriptions?: Array<{ content: string; imageUrl: string | null }>
  militaryUnit?: { id: string; name: string } | null
  builtAtFacility?: { id: string; name: string | null; companyId: string } | null
  keel_laid_date?: Date | null
  launched_date?: Date | null
  _count?: { sideWeapons: number }
  sideWeapons?: DeploymentRow[]
}

/** DATETIME → 'YYYY-MM-DD' (UTC 기준 — 날짜만 담는 칸) */
const toIsoDay = (value: Date | null | undefined): string | null =>
  value ? new Date(value).toISOString().slice(0, 10) : null

const toNum = (value: unknown): number | null => {
  if (value == null) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

const signedYear = (year: number | null | undefined, era: string | null | undefined) =>
  year == null ? null : era === 'BC' ? -Math.abs(year) : year

export function isWeaponKind(value: string): value is WeaponKind {
  return (WEAPON_KINDS as readonly string[]).includes(value)
}

@Injectable()
export class WeaponService {
  constructor(private readonly prisma: PrismaService) {}

  /** kind별 Prisma 위임자 — 네 표가 공통 칸 이름을 공유해 같은 호출로 다룬다 */
  // 네 표의 위임자 타입이 서로 달라 하나로 묶을 공통 타입이 없다 — 반환 행은 WeaponRow로 좁힌다
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private delegate(kind: WeaponKind): any {
    switch (kind) {
      case 'WEAPON':
        return this.prisma.weapon
      case 'GROUND_VEHICLE':
        return this.prisma.groundVehicle
      case 'AIRCRAFT':
        return this.prisma.aircraft
      case 'NAVAL_VESSEL':
        return this.prisma.navalVessel
    }
  }

  private listInclude(kind: WeaponKind) {
    return {
      ...COUNTRY_SELECT,
      _count: { select: { sideWeapons: true } },
      ...(kind === 'WEAPON'
        ? {
            descriptions: {
              where: { title: WEAPON_OVERVIEW_TITLE },
              take: 1,
              select: { content: true, imageUrl: true },
            },
          }
        : {}),
    }
  }

  private toListItem(kind: WeaponKind, row: WeaponRow): WeaponListItemDto {
    const overview = kind === 'WEAPON' ? row.descriptions?.[0] : null
    return {
      id: row.id,
      kind,
      name: row.name,
      category: (row[CATEGORY_FIELD[kind]] as string | null | undefined) ?? null,
      countryId: row.countryId ?? null,
      historicalCountryId: row.historicalCountryId ?? null,
      countryName: row.historicalCountry?.name ?? row.country?.name ?? null,
      countryFlagEmoji: row.historicalCountry ? null : (row.country?.flagEmoji ?? null),
      manufacturerCompanyId: row.manufacturerCompanyId ?? null,
      manufacturerName:
        row.manufacturerCompany?.organization?.name ?? row.manufacturer ?? null,
      introducedYear: row.introducedYear ?? null,
      retiredYear: row.retiredYear ?? null,
      status: (row.status as OperationalStatusDto | undefined) ?? null,
      imageUrl: (kind === 'WEAPON' ? overview?.imageUrl : row.imageUrl) ?? null,
      deploymentCount: row._count?.sideWeapons ?? 0,
    }
  }

  async list(params: {
    kind?: string
    search?: string
    countryId?: string
    historicalCountryId?: string
    manufacturerCompanyId?: string
  }): Promise<WeaponListItemDto[]> {
    const kinds: WeaponKind[] = params.kind
      ? isWeaponKind(params.kind)
        ? [params.kind]
        : (() => {
            throw new BadRequestException(`알 수 없는 병기 종류: ${params.kind}`)
          })()
      : [...WEAPON_KINDS]
    const searchText = params.search?.trim()
    const countryId = params.countryId?.trim()
    const historicalCountryId = params.historicalCountryId?.trim()
    const manufacturerCompanyId = params.manufacturerCompanyId?.trim()
    const where = {
      ...(searchText ? { name: { contains: searchText } } : {}),
      ...(countryId ? { countryId } : {}),
      ...(historicalCountryId ? { historicalCountryId } : {}),
      ...(manufacturerCompanyId ? { manufacturerCompanyId } : {}),
    }

    const groups = await Promise.all(
      kinds.map(async (kind) => {
        const rows = await this.delegate(kind).findMany({
          where,
          orderBy: { name: 'asc' },
          include: this.listInclude(kind),
        })
        return (rows as WeaponRow[]).map((row) => this.toListItem(kind, row))
      }),
    )
    return groups.flat().sort((left, right) => left.name.localeCompare(right.name, 'ko'))
  }

  async getById(kind: WeaponKind, id: string): Promise<WeaponDetailDto> {
    const row: WeaponRow | null = await this.delegate(kind).findUnique({
      where: { id },
      include: {
        ...this.listInclude(kind),
        ...(kind === 'NAVAL_VESSEL'
          ? {
              militaryUnit: { select: { id: true, name: true } },
              builtAtFacility: { select: { id: true, name: true, companyId: true } },
            }
          : {}),
        sideWeapons: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            quantity: true,
            lost: true,
            role: true,
            deployedUnit: { select: { militaryUnit: { select: { name: true } } } },
            side: {
              select: {
                id: true,
                name: true,
                color: true,
                event: {
                  select: {
                    id: true,
                    title: true,
                    startYear: true,
                    startEra: true,
                    endYear: true,
                    endEra: true,
                  },
                },
              },
            },
          },
        },
      },
    })
    if (!row) throw new NotFoundException('병기·장비를 찾을 수 없습니다')

    const deployments: WeaponDeploymentDto[] = (row.sideWeapons ?? [])
      .map((sw) => ({
        id: sw.id,
        eventId: sw.side.event.id,
        eventTitle: sw.side.event.title,
        eventStartYear: signedYear(sw.side.event.startYear, sw.side.event.startEra),
        eventEndYear: signedYear(sw.side.event.endYear, sw.side.event.endEra),
        sideId: sw.side.id,
        sideName: sw.side.name,
        sideColor: sw.side.color ?? null,
        deployedUnitName: sw.deployedUnit?.militaryUnit?.name ?? null,
        quantity: sw.quantity ?? null,
        lost: sw.lost ?? null,
        role: sw.role ?? null,
      }))
      .sort(
        (left, right) =>
          (left.eventStartYear ?? Number.MAX_SAFE_INTEGER) -
          (right.eventStartYear ?? Number.MAX_SAFE_INTEGER),
      )

    const specs: WeaponSpecs = {}
    for (const field of WEAPON_SPEC_FIELDS[kind]) {
      const raw = row[field.key]
      specs[field.key] =
        field.type === 'enum' ? ((raw as string | null | undefined) ?? null) : toNum(raw)
    }

    const overview = kind === 'WEAPON' ? row.descriptions?.[0] : null
    return {
      ...this.toListItem(kind, row),
      armament: kind === 'WEAPON' ? null : (row.armament ?? null),
      manufacturer: kind === 'WEAPON' ? null : (row.manufacturer ?? null),
      features: kind === 'WEAPON' ? null : (row.features ?? null),
      description: (kind === 'WEAPON' ? overview?.content : row.description) ?? null,
      specs,
      vessel:
        kind === 'NAVAL_VESSEL'
          ? {
              militaryUnit: row.militaryUnit ?? null,
              builtAtFacility: row.builtAtFacility ?? null,
              keelLaidDate: toIsoDay(row.keel_laid_date),
              launchedDate: toIsoDay(row.launched_date),
            }
          : null,
      deployments,
      createdAt: new Date(row.createdAt).toISOString(),
      updatedAt: new Date(row.updatedAt).toISOString(),
    }
  }

  async create(dto: CreateWeaponDto): Promise<WeaponDetailDto> {
    const kind = dto.kind
    const data = this.buildData(kind, dto, true)
    const created = await this.delegate(kind).create({ data, select: { id: true } })
    if (kind === 'WEAPON') {
      await this.syncWeaponOverview(created.id, dto.description, dto.imageUrl)
    }
    return this.getById(kind, created.id)
  }

  async update(kind: WeaponKind, id: string, dto: UpdateWeaponDto): Promise<WeaponDetailDto> {
    await this.assertExists(kind, id)
    const data = this.buildData(kind, dto, false)
    if (Object.keys(data).length > 0) {
      await this.delegate(kind).update({ where: { id }, data })
    }
    if (kind === 'WEAPON' && (dto.description !== undefined || dto.imageUrl !== undefined)) {
      await this.syncWeaponOverview(id, dto.description, dto.imageUrl)
    }
    return this.getById(kind, id)
  }

  /** 사건에 투입된 기록이 있으면 지우지 않는다 — 진영의 투입 기록이 함께 사라진다(FK Cascade) */
  async remove(kind: WeaponKind, id: string): Promise<void> {
    await this.assertExists(kind, id)
    const used = await this.prisma.sideWeapon.count({ where: { [SIDE_WEAPON_FK[kind]]: id } })
    if (used > 0) {
      throw new ConflictException(
        `사건 진영 ${used}곳에 투입된 병기입니다. 투입 기록을 먼저 정리해 주세요.`,
      )
    }
    await this.delegate(kind).delete({ where: { id } })
  }

  private async assertExists(kind: WeaponKind, id: string) {
    const found = await this.delegate(kind).findUnique({ where: { id }, select: { id: true } })
    if (!found) throw new NotFoundException('병기·장비를 찾을 수 없습니다')
  }

  /** 화기 '개요' 설명 한 건을 만들거나 고치거나(내용·이미지가 다 비면) 지운다 */
  private async syncWeaponOverview(
    weaponId: string,
    description: string | null | undefined,
    imageUrl: string | null | undefined,
  ) {
    const existing = await this.prisma.weaponDescription.findFirst({
      where: { weaponId, title: WEAPON_OVERVIEW_TITLE },
    })
    const content =
      description !== undefined ? (description?.trim() ?? '') : (existing?.content ?? '')
    const image = imageUrl !== undefined ? (imageUrl?.trim() || null) : (existing?.imageUrl ?? null)

    if (!content && !image) {
      if (existing) await this.prisma.weaponDescription.delete({ where: { id: existing.id } })
      return
    }
    if (existing) {
      await this.prisma.weaponDescription.update({
        where: { id: existing.id },
        data: { content, imageUrl: image },
      })
    } else {
      await this.prisma.weaponDescription.create({
        data: { weaponId, title: WEAPON_OVERVIEW_TITLE, content, imageUrl: image, displayOrder: 0 },
      })
    }
  }

  /** DTO → Prisma data. 이 kind에 없는 칸이 오면 400 */
  private buildData(
    kind: WeaponKind,
    dto: CreateWeaponDto | UpdateWeaponDto,
    isCreate: boolean,
  ): Record<string, unknown> {
    const data: Record<string, unknown> = {}
    const set = (key: string, value: unknown) => {
      if (value !== undefined) data[key] = value
    }

    if (dto.name !== undefined) set('name', dto.name.trim())
    if (isCreate && !dto.name?.trim()) throw new BadRequestException('이름을 입력해 주세요')

    if (dto.category !== undefined) {
      if (dto.category !== null && !WEAPON_CATEGORY_VALUES[kind].includes(dto.category)) {
        throw new BadRequestException(`이 종류에 없는 분류입니다: ${dto.category}`)
      }
      set(CATEGORY_FIELD[kind], dto.category)
    }

    set('countryId', dto.countryId)
    set('historicalCountryId', dto.historicalCountryId)
    set('manufacturerCompanyId', dto.manufacturerCompanyId)
    set('introducedYear', dto.introducedYear)
    set('retiredYear', dto.retiredYear)
    if (
      dto.introducedYear != null &&
      dto.retiredYear != null &&
      dto.retiredYear < dto.introducedYear
    ) {
      throw new BadRequestException('퇴역 연도가 도입 연도보다 앞섭니다')
    }

    if (kind === 'WEAPON') {
      for (const key of ['status', 'armament', 'manufacturer', 'features'] as const) {
        if (dto[key] != null) {
          throw new BadRequestException(`보병화기·화포에는 '${key}' 칸이 없습니다`)
        }
      }
    } else {
      set('status', dto.status)
      for (const key of ASSET_TEXT_FIELDS) {
        const text = dto[key]
        set(key, text === undefined ? undefined : text === null ? null : text.trim() || null)
      }
    }

    const vesselOnly = {
      militaryUnitId: dto.militaryUnitId,
      builtAtFacilityId: dto.builtAtFacilityId,
      keel_laid_date: dto.keelLaidDate,
      launched_date: dto.launchedDate,
    }
    if (kind === 'NAVAL_VESSEL') {
      set('militaryUnitId', vesselOnly.militaryUnitId)
      set('builtAtFacilityId', vesselOnly.builtAtFacilityId)
      for (const key of ['keel_laid_date', 'launched_date'] as const) {
        const day = vesselOnly[key]
        set(key, day === undefined ? undefined : day === null ? null : new Date(`${day}T00:00:00.000Z`))
      }
      if (dto.keelLaidDate && dto.launchedDate && dto.launchedDate < dto.keelLaidDate) {
        throw new BadRequestException('진수일이 기공일보다 앞섭니다')
      }
    } else if (Object.values(vesselOnly).some((value) => value != null)) {
      throw new BadRequestException('배속 부대·건조 시설·기공/진수일은 함선에만 있습니다')
    }

    if (dto.specs) {
      const defs = WEAPON_SPEC_FIELDS[kind]
      for (const [key, raw] of Object.entries(dto.specs)) {
        const def = defs.find((fieldDef) => fieldDef.key === key)
        if (!def) throw new BadRequestException(`이 종류에 없는 제원입니다: ${key}`)
        if (raw === null || raw === '') {
          data[key] = null
          continue
        }
        if (def.type === 'enum') {
          if (typeof raw !== 'string' || !def.values?.includes(raw)) {
            throw new BadRequestException(`'${key}' 값이 올바르지 않습니다`)
          }
          data[key] = raw
          continue
        }
        const numeric = typeof raw === 'number' ? raw : Number(raw)
        if (!Number.isFinite(numeric) || numeric < 0) {
          throw new BadRequestException(`'${key}'에는 0 이상의 숫자를 넣어 주세요`)
        }
        data[key] = def.type === 'int' ? Math.round(numeric) : numeric
      }
    }

    return data
  }
}
