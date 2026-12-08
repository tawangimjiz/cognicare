import { Controller, Get, Query, Req, Res, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import type { AuthUser } from '../auth/auth.types';
import { ResearchExportQuery } from './dto/export.dto';
import { ResearchService } from './research.service';

@Controller('research')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ResearchController {
  constructor(private readonly research: ResearchService) {}

  /** Doctors with users.can_export_research only (checked in the service against the DB, not the token). */
  @Get('export.csv') @Roles('doctor')
  async export(
    @CurrentUser() u: AuthUser, @Query() q: ResearchExportQuery, @Req() req: { ip?: string },
    @Res({ passthrough: true }) res: { setHeader(name: string, value: string): void },
  ): Promise<string> {
    const { filename, csv } = await this.research.exportCsv(u, q.dataset, req.ip ?? null);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    return csv;
  }
}
