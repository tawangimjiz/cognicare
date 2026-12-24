import {
  Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, UseGuards,
} from '@nestjs/common';
import { AccessService } from '../users/access.service';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import type { AuthUser } from '../auth/auth.types';
import { GrantConsentDto, GrantConsentOnBehalfDto } from './dto/consent.dto';
import { ConsentsService } from './consents.service';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class ConsentsController {
  constructor(private readonly consents: ConsentsService, private readonly access: AccessService) {}

  @Get('consents/me') @Roles('patient')
  status(@CurrentUser() u: AuthUser) {
    return this.consents.statusFor(u.id);
  }

  @Post('consents/me') @Roles('patient') @HttpCode(201)
  async grantSelf(@CurrentUser() u: AuthUser, @Body() dto: GrantConsentDto): Promise<void> {
    await this.consents.grant(u, u.id, dto.type, dto.version);
  }

  @Delete('consents/me/gameplay_data') @Roles('patient') @HttpCode(204)
  async revokeSelf(@CurrentUser() u: AuthUser): Promise<void> {
    await this.consents.revoke(u, u.id, 'gameplay_data');
  }

  @Delete('consents/me/research') @Roles('patient') @HttpCode(204)
  async revokeResearchSelf(@CurrentUser() u: AuthUser): Promise<void> {
    await this.consents.revoke(u, u.id, 'research');
  }

  @Delete('consents/me/camera_identity') @Roles('patient') @HttpCode(204)
  async revokeCameraSelf(@CurrentUser() u: AuthUser): Promise<void> {
    await this.consents.revoke(u, u.id, 'camera_identity');
  }

  @Post('patients/:id/consents') @Roles('doctor') @HttpCode(201)
  async grantFor(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: GrantConsentOnBehalfDto): Promise<void> {
    await this.access.assertCanAccessPatient(u, id);
    await this.consents.grant(u, id, dto.type, dto.version);
  }

  @Delete('patients/:id/consents/gameplay_data') @Roles('doctor') @HttpCode(204)
  async revokeFor(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.access.assertCanAccessPatient(u, id);
    await this.consents.revoke(u, id, 'gameplay_data');
  }

  @Get('patients/:id/consents') @Roles('doctor', 'caregiver')
  async history(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.access.assertCanAccessPatient(u, id);
    return this.consents.history(u, id);
  }
}
