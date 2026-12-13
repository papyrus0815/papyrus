/**
 * 죽음에 관여한 쪽(PersonDeathAgent) DTO — 암살·처형·전사에서 '누가 죽였나'.
 *
 * 피살자 화면은 asVictim(가해자 목록), 가해자 화면은 asAgent(관여한 죽음)를 쓴다.
 * 가해자는 인물·조직·이름 글 중 하나 이상(서버가 강제).
 */
import { ApiProperty } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator'

export const DEATH_AGENT_ROLES = ['EXECUTOR', 'MASTERMIND', 'ACCOMPLICE'] as const
export type DeathAgentRoleDto = (typeof DEATH_AGENT_ROLES)[number]

/** 화면이 이름 순서(성·이름)를 정하는 데 쓰는 칸 — person-display-name과 같은 모양 */
export interface DeathAgentPersonRef {
  id: string
  name: string
  surname: string | null
  middleName: string | null
  nameDisplayOrder: string | null
  country: { defaultNameDisplayOrder: string | null } | null
}

/** 피살자 기준 — 가해자 한 줄 */
export interface PersonDeathAgentView {
  id: string
  role: DeathAgentRoleDto
  agentPerson: DeathAgentPersonRef | null
  agentOrganization: { id: string; name: string } | null
  agentLabel: string | null
  event: { id: string; title: string } | null
  note: string | null
  sortOrder: number
}

/** 가해자 기준 — 이 인물이 관여한 죽음 한 줄 */
export interface PersonCausedDeathView {
  id: string
  role: DeathAgentRoleDto
  victim: DeathAgentPersonRef & {
    deathDate: string | null
    deathDatePrecision: string | null
    deathEra: string | null
    deathType: string | null
  }
  event: { id: string; title: string } | null
  note: string | null
}

export interface PersonDeathAgentsResponse {
  asVictim: PersonDeathAgentView[]
  asAgent: PersonCausedDeathView[]
}

export class PersonDeathAgentInputDto {
  @ApiProperty({ enum: DEATH_AGENT_ROLES })
  @IsIn(DEATH_AGENT_ROLES)
  role!: DeathAgentRoleDto

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @ValidateIf((_dto: unknown, value: unknown) => value != null)
  @IsString()
  agentPersonId?: string | null

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @ValidateIf((_dto: unknown, value: unknown) => value != null)
  @IsString()
  agentOrganizationId?: string | null

  @ApiProperty({ required: false, nullable: true, description: '인물·조직으로 등록되지 않은 가해자 이름' })
  @IsOptional()
  @ValidateIf((_dto: unknown, value: unknown) => value != null)
  @IsString()
  @MaxLength(100)
  agentLabel?: string | null

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @ValidateIf((_dto: unknown, value: unknown) => value != null)
  @IsString()
  eventId?: string | null

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @ValidateIf((_dto: unknown, value: unknown) => value != null)
  @IsString()
  @MaxLength(2000)
  note?: string | null
}

export class SyncPersonDeathAgentsDto {
  @ApiProperty({ type: [PersonDeathAgentInputDto] })
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => PersonDeathAgentInputDto)
  agents!: PersonDeathAgentInputDto[]
}
