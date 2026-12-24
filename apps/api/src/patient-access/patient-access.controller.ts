import {
  Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import type { AuthUser } from '../auth/auth.types';
import { CreatePatientDto, SetHnDto, SetPinDto } from './dto/patient-access.dto';
import { PatientAccessService } from './patient-access.service';

@Controller('patients')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('doctor')
export class PatientCreateController {
  constructor(private readonly svc: PatientAccessService) {}

  @Post()
  create(@CurrentUser() u: AuthUser, @Body() dto: CreatePatientDto) {
    return this.svc.createPatient(u, dto);
  }
}

@Controller('patients/:id')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('doctor', 'caregiver')
export class PatientAccessController {
  constructor(private readonly svc: PatientAccessService) {}

  @Get('credentials')
  credentials(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.credentials(u, id);
  }

  @Put('pin')
  @HttpCode(204)
  async setPin(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetPinDto) {
    await this.svc.setPin(u, id, dto.pin);
  }

  @Post('card')
  issueCard(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.issueCard(u, id);
  }

  @Delete('card')
  @HttpCode(204)
  async revokeCard(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.svc.revokeCard(u, id);
  }

  @Put('hn')
  @HttpCode(204)
  @Roles('doctor')
  async setHn(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetHnDto) {
    await this.svc.setHn(u, id, dto.hn);
  }

  @Get('audit')
  audit(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query('limit') limit?: string) {
    const n = Number(limit);
    return this.svc.audit(u, id, limit && Number.isInteger(n) ? n : 20);
  }
}
