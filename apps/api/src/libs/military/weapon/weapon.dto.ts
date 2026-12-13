/**
 * 병기·장비 카탈로그 DTO.
 *
 * 마스터는 네 표(weapons·ground_vehicles·aircraft·naval_vessels)로 나뉘어 있지만, 화면과 API는
 * `kind` 하나로 묶어 다룬다. 공통 칸(이름·분류·운용국·제조 기업·도입/퇴역)은 평평한 필드로,
 * 종류마다 다른 제원은 `specs` 한 묶음으로 받는다 — 어떤 키가 허용되는지는 `WEAPON_SPEC_FIELDS`가 정한다.
 */
import { ApiProperty } from '@nestjs/swagger'
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator'

export const WEAPON_KINDS = ['WEAPON', 'GROUND_VEHICLE', 'AIRCRAFT', 'NAVAL_VESSEL'] as const
export type WeaponKind = (typeof WEAPON_KINDS)[number]

/** 종류별 분류(enum) 값 — 스키마 enum과 같은 순서 */
export const WEAPON_CATEGORY_VALUES: Record<WeaponKind, readonly string[]> = {
  WEAPON: [
    'RIFLE',
    'PISTOL',
    'MACHINE_GUN',
    'SHOTGUN',
    'SNIPER_RIFLE',
    'SUBMACHINE_GUN',
    'GRENADE_LAUNCHER',
    'ANTI_TANK',
    'ARTILLERY',
    'MORTAR',
    'ROCKET_ARTILLERY',
    'OTHER',
  ],
  GROUND_VEHICLE: [
    'TANK',
    'ARMORED_PERSONNEL_CARRIER',
    'INFANTRY_FIGHTING_VEHICLE',
    'SELF_PROPELLED_ARTILLERY',
    'ANTI_AIRCRAFT',
    'UTILITY',
    'OTHER',
  ],
  AIRCRAFT: ['FIGHTER', 'BOMBER', 'TRANSPORT', 'HELICOPTER', 'RECONNAISSANCE', 'DRONE', 'OTHER'],
  NAVAL_VESSEL: [
    'BATTLESHIP',
    'AIRCRAFT_CARRIER',
    'DESTROYER',
    'FRIGATE',
    'CRUISER',
    'SUBMARINE',
    'PATROL_BOAT',
    'AMPHIBIOUS_ASSAULT_SHIP',
    'OTHER',
  ],
}

export const OPERATIONAL_STATUS_VALUES = [
  'ACTIVE',
  'INACTIVE',
  'RETIRED',
  'IN_DEVELOPMENT',
  'PROTOTYPE',
  'UNKNOWN',
] as const
export type OperationalStatusDto = (typeof OPERATIONAL_STATUS_VALUES)[number]

export type WeaponSpecFieldType = 'int' | 'decimal' | 'enum'

export interface WeaponSpecFieldDef {
  key: string
  type: WeaponSpecFieldType
  /** type이 enum일 때 허용 값 */
  values?: readonly string[]
}

const GROUND_ENGINE = ['DIESEL', 'GASOLINE', 'GAS_TURBINE', 'ELECTRIC', 'HYBRID', 'OTHER'] as const
const AIRCRAFT_ENGINE = ['TURBOFAN', 'TURBOJET', 'TURBOPROP', 'PISTON', 'ELECTRIC', 'OTHER'] as const
const NAVAL_PROPULSION = [
  'SAIL',
  'OARS',
  'STEAM_PISTON',
  'STEAM_TURBINE',
  'DIESEL',
  'GAS_TURBINE',
  'NUCLEAR',
  'DIESEL_ELECTRIC',
  'COMBINED',
  'OTHER',
] as const

/** 종류별 제원 칸 — 키는 Prisma 필드명 그대로 */
export const WEAPON_SPEC_FIELDS: Record<WeaponKind, readonly WeaponSpecFieldDef[]> = {
  WEAPON: [
    { key: 'caliberMm', type: 'decimal' },
    { key: 'maxRangeM', type: 'int' },
    { key: 'weightKg', type: 'decimal' },
  ],
  GROUND_VEHICLE: [
    { key: 'weightTon', type: 'decimal' },
    { key: 'crewCount', type: 'int' },
    { key: 'armorThicknessMm', type: 'decimal' },
    { key: 'maxSpeedKph', type: 'decimal' },
    { key: 'enginePowerHp', type: 'int' },
    { key: 'engineType', type: 'enum', values: GROUND_ENGINE },
    { key: 'lengthM', type: 'decimal' },
    { key: 'widthM', type: 'decimal' },
    { key: 'heightM', type: 'decimal' },
    { key: 'manufactureYear', type: 'int' },
  ],
  AIRCRAFT: [
    { key: 'crewCount', type: 'int' },
    { key: 'maxSpeedKph', type: 'decimal' },
    { key: 'rangeKm', type: 'decimal' },
    { key: 'serviceCeilingM', type: 'int' },
    { key: 'engineCount', type: 'int' },
    { key: 'engineType', type: 'enum', values: AIRCRAFT_ENGINE },
    { key: 'weightTon', type: 'decimal' },
    { key: 'maxTakeoffWeight', type: 'decimal' },
    { key: 'lengthM', type: 'decimal' },
    { key: 'wingspanM', type: 'decimal' },
    { key: 'heightM', type: 'decimal' },
    { key: 'firstFlightYear', type: 'int' },
  ],
  NAVAL_VESSEL: [
    { key: 'displacementTon', type: 'decimal' },
    { key: 'crewCount', type: 'int' },
    { key: 'maxSpeedKnots', type: 'decimal' },
    { key: 'propulsionType', type: 'enum', values: NAVAL_PROPULSION },
    { key: 'lengthM', type: 'decimal' },
    { key: 'beamM', type: 'decimal' },
    { key: 'draftM', type: 'decimal' },
    { key: 'firstCommissionYear', type: 'int' },
  ],
}

export type WeaponSpecValue = number | string | null
export type WeaponSpecs = Record<string, WeaponSpecValue>

/** 목록 한 줄 */
export interface WeaponListItemDto {
  id: string
  kind: WeaponKind
  name: string
  category: string | null
  countryId: string | null
  historicalCountryId: string | null
  countryName: string | null
  countryFlagEmoji: string | null
  manufacturerCompanyId: string | null
  manufacturerName: string | null
  introducedYear: number | null
  retiredYear: number | null
  status: OperationalStatusDto | null
  imageUrl: string | null
  /** 사건 진영·부대에 투입된 기록 수 */
  deploymentCount: number
}

/** 이 병기가 투입된 사건 진영 한 줄 */
export interface WeaponDeploymentDto {
  id: string
  eventId: string
  eventTitle: string
  eventStartYear: number | null
  eventEndYear: number | null
  sideId: string
  sideName: string
  sideColor: string | null
  deployedUnitName: string | null
  quantity: number | null
  lost: number | null
  role: string | null
}

/** 함선만의 칸 — 배속 부대(부대 상세 '배속 함선'이 읽는 값)·건조 조선소·기공/진수일 */
export interface WeaponVesselDto {
  militaryUnit: { id: string; name: string } | null
  builtAtFacility: { id: string; name: string | null; companyId: string } | null
  /** YYYY-MM-DD */
  keelLaidDate: string | null
  /** YYYY-MM-DD */
  launchedDate: string | null
}

export interface WeaponDetailDto extends WeaponListItemDto {
  armament: string | null
  /** 제조사 이름(문자) — 기업으로 등록 안 된 조병창 등 */
  manufacturer: string | null
  features: string | null
  description: string | null
  specs: WeaponSpecs
  /** 함선이면 함선 칸, 아니면 null */
  vessel: WeaponVesselDto | null
  deployments: WeaponDeploymentDto[]
  createdAt: string
  updatedAt: string
}

class WeaponWriteBaseDto {
  @ApiProperty({ required: false, nullable: true, description: '분류 — kind별 enum 값 (예: TANK, FIGHTER)' })
  @IsOptional()
  @ValidateIf((_dto: unknown, value: unknown) => value != null)
  @IsString()
  category?: string | null

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @ValidateIf((_dto: unknown, value: unknown) => value != null)
  @IsString()
  countryId?: string | null

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @ValidateIf((_dto: unknown, value: unknown) => value != null)
  @IsString()
  historicalCountryId?: string | null

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @ValidateIf((_dto: unknown, value: unknown) => value != null)
  @IsString()
  manufacturerCompanyId?: string | null

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @ValidateIf((_dto: unknown, value: unknown) => value != null)
  @IsInt()
  introducedYear?: number | null

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @ValidateIf((_dto: unknown, value: unknown) => value != null)
  @IsInt()
  retiredYear?: number | null

  @ApiProperty({ required: false, nullable: true, enum: OPERATIONAL_STATUS_VALUES })
  @IsOptional()
  @ValidateIf((_dto: unknown, value: unknown) => value != null)
  @IsIn(OPERATIONAL_STATUS_VALUES)
  status?: OperationalStatusDto | null

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @ValidateIf((_dto: unknown, value: unknown) => value != null)
  @IsString()
  @MaxLength(255)
  armament?: string | null

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @ValidateIf((_dto: unknown, value: unknown) => value != null)
  @IsString()
  @MaxLength(100)
  manufacturer?: string | null

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @ValidateIf((_dto: unknown, value: unknown) => value != null)
  @IsString()
  @MaxLength(255)
  features?: string | null

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @ValidateIf((_dto: unknown, value: unknown) => value != null)
  @IsString()
  description?: string | null

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @ValidateIf((_dto: unknown, value: unknown) => value != null)
  @IsString()
  @MaxLength(255)
  imageUrl?: string | null

  @ApiProperty({ required: false, nullable: true, description: '함선 전용 — 배속 부대' })
  @IsOptional()
  @ValidateIf((_dto: unknown, value: unknown) => value != null)
  @IsString()
  militaryUnitId?: string | null

  @ApiProperty({ required: false, nullable: true, description: '함선 전용 — 건조 시설(조선소)' })
  @IsOptional()
  @ValidateIf((_dto: unknown, value: unknown) => value != null)
  @IsString()
  builtAtFacilityId?: string | null

  @ApiProperty({ required: false, nullable: true, description: '함선 전용 — 기공일 YYYY-MM-DD' })
  @IsOptional()
  @ValidateIf((_dto: unknown, value: unknown) => value != null)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '기공일은 YYYY-MM-DD로 넣어 주세요' })
  keelLaidDate?: string | null

  @ApiProperty({ required: false, nullable: true, description: '함선 전용 — 진수일 YYYY-MM-DD' })
  @IsOptional()
  @ValidateIf((_dto: unknown, value: unknown) => value != null)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '진수일은 YYYY-MM-DD로 넣어 주세요' })
  launchedDate?: string | null

  @ApiProperty({ required: false, description: '종류별 제원 — 키는 WEAPON_SPEC_FIELDS 참고' })
  @IsOptional()
  @IsObject()
  specs?: WeaponSpecs
}

export class CreateWeaponDto extends WeaponWriteBaseDto {
  @ApiProperty({ enum: WEAPON_KINDS })
  @IsIn(WEAPON_KINDS)
  kind!: WeaponKind

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string
}

export class UpdateWeaponDto extends WeaponWriteBaseDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string
}
