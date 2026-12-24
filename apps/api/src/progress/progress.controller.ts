import { BadRequestException, Controller, Get, Param, Query, Req, UseGuards } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { AccessService } from '../users/access.service';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import type { AuthUser } from '../auth/auth.types';
import { ProgressService } from './progress.service';

@Controller('progress')
@UseGuards(JwtAuthGuard)
export class ProgressController {
  constructor(
    private readonly progress: ProgressService, private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  @Get(':userId/calendar')
  async calendar(
    @CurrentUser() user: AuthUser, @Param('userId') userId: string, @Query('month') month: string | undefined,
    @Req() req: { ip?: string },
  ) {
    const pid = this.access.resolvePatientId(user, userId);
    await this.access.assertCanAccessPatient(user, pid);
    if (typeof month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      throw new BadRequestException('month must be YYYY-MM');
    }
    if (user.role !== 'patient') {
      await this.audit.log({ actor: user, action: 'patient.view.progress', patientId: pid, ip: req.ip ?? null });
    }
    return this.progress.calendar(pid, month);
  }

  @Get(':userId/difficulty-threshold')
  async difficultyThreshold(@CurrentUser() user: AuthUser, @Param('userId') userId: string, @Req() req: { ip?: string }) {
    const pid = this.access.resolvePatientId(user, userId);
    await this.access.assertCanAccessPatient(user, pid);
    if (user.role !== 'patient') {
      await this.audit.log({ actor: user, action: 'patient.view.progress', patientId: pid, ip: req.ip ?? null });
    }
    return this.progress.difficultyThreshold(pid);
  }

  @Get(':userId/baseline-trend')
  async baselineTrend(@CurrentUser() user: AuthUser, @Param('userId') userId: string, @Req() req: { ip?: string }) {
    const pid = this.access.resolvePatientId(user, userId);
    await this.access.assertCanAccessPatient(user, pid);
    if (user.role !== 'patient') {
      await this.audit.log({ actor: user, action: 'patient.view.progress', patientId: pid, ip: req.ip ?? null });
    }
    return this.progress.baselineTrend(pid);
  }

  @Get(':userId')
  async get(@CurrentUser() user: AuthUser, @Param('userId') userId: string, @Req() req: { ip?: string }) {
    const pid = this.access.resolvePatientId(user, userId);
    await this.access.assertCanAccessPatient(user, pid);
    if (user.role !== 'patient') {
      await this.audit.log({ actor: user, action: 'patient.view.progress', patientId: pid, ip: req.ip ?? null });
    }
    return this.progress.get(pid);
  }
}
