import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common'
import { AuthGuard } from '@nestjs/passport'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'

import { DevWorklogService } from './dev-worklog.service'
import type {
  CreateDevWorklogInput,
  DevWorklogEntry,
  UpdateDevWorklogInput,
} from './dev-worklog.types'

@ApiTags('dev-worklog')
@ApiBearerAuth()
@Controller('dev-worklog')
@UseGuards(AuthGuard('jwt'))
export class DevWorklogController {
  constructor(private readonly worklog: DevWorklogService) {}

  @Get()
  list(): DevWorklogEntry[] {
    return this.worklog.list()
  }

  @Post()
  create(@Body() body: CreateDevWorklogInput): DevWorklogEntry {
    return this.worklog.create(body)
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() body: UpdateDevWorklogInput,
  ): DevWorklogEntry {
    return this.worklog.update(id, body)
  }

  @Delete(':id')
  remove(@Param('id') id: string): { deletedId: string } {
    return this.worklog.remove(id)
  }
}
