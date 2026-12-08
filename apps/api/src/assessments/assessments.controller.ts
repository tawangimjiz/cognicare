import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import type { AuthUser } from '../auth/auth.types';
import { CreateAssessmentDto } from './dto/assessment.dto';
import { AssessmentsService } from './assessments.service';

@Controller('patients/:id/assessments')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('doctor', 'caregiver')
export class AssessmentsController {
  constructor(private readonly svc: AssessmentsService) {}

  @Get()
  list(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Req() req: { ip?: string }) {
    return this.svc.list(u, id, req.ip ?? null);
  }

  @Post()
  @Roles('doctor')
  create(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateAssessmentDto, @Req() req: { ip?: string }) {
    return this.svc.create(u, id, dto, req.ip ?? null);
  }

  @Delete(':aid')
  @HttpCode(204)
  @Roles('doctor')
  async remove(
    @CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('aid', ParseUUIDPipe) aid: string,
    @Req() req: { ip?: string },
  ) {
    await this.svc.remove(u, id, aid, req.ip ?? null);
  }
}
