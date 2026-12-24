import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import type { AuthUser } from '../auth/auth.types';
import { CreateCheerDto } from './dto/cheer.dto';
import { CheersService } from './cheers.service';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class CheersController {
  constructor(private readonly svc: CheersService) {}

  @Get('cheers/me')
  @Roles('patient')
  mine(@CurrentUser() u: AuthUser) {
    return this.svc.mine(u.id);
  }

  @Get('patients/:id/cheers')
  @Roles('doctor', 'caregiver')
  list(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.list(u, id);
  }

  @Post('patients/:id/cheers')
  @Roles('doctor', 'caregiver')
  send(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateCheerDto, @Req() req: { ip?: string }) {
    return this.svc.send(u, id, dto.text, req.ip ?? null);
  }

  @Delete('patients/:id/cheers/:cid')
  @HttpCode(204)
  @Roles('doctor', 'caregiver')
  async remove(
    @CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('cid', ParseUUIDPipe) cid: string,
    @Req() req: { ip?: string },
  ) {
    await this.svc.remove(u, id, cid, req.ip ?? null);
  }
}
