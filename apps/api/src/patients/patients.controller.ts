import { BadRequestException, Controller, Get, Param, Query, Req, UseGuards } from '@nestjs/common';
import type { PatientStatus } from '@cognicare/shared';
import { AuditService } from '../audit/audit.service';
import { AccessService } from '../users/access.service';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import type { AuthUser } from '../auth/auth.types';
import { PatientsService } from './patients.service';

const STATUSES = ['watch', 'improving', 'stable', 'new'];

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('doctor', 'caregiver')
export class PatientsController {
  constructor(
    private readonly patients: PatientsService, private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  @Get('patients')
  async list(
    @CurrentUser() user: AuthUser, @Req() req: { ip?: string },
    @Query('status') status?: string, @Query('q') q?: string,
  ) {
    if (status && !STATUSES.includes(status)) throw new BadRequestException('invalid status');
    const rows = await this.patients.list(user, status as PatientStatus | undefined, q);
    if (user.role !== 'patient') {
      await this.audit.log({ actor: user, action: 'patient.list', patientId: null, ip: req.ip ?? null, metadata: { count: rows.length } });
    }
    return rows;
  }

  @Get('alerts')
  alerts(@CurrentUser() user: AuthUser) {
    return this.patients.alerts(user);
  }

  @Get('report/:userId')
  async report(
    @CurrentUser() user: AuthUser, @Param('userId') userId: string,
    @Query('from') from?: string, @Query('to') to?: string,
    @Req() req?: { ip?: string },
  ) {
    const pid = this.access.resolvePatientId(user, userId);
    await this.access.assertCanAccessPatient(user, pid);
    if (user.role !== 'patient') {
      await this.audit.log({ actor: user, action: 'patient.view.report', patientId: pid, ip: req?.ip ?? null, metadata: { from, to } });
    }
    return this.patients.report(pid, from, to);
  }
}
