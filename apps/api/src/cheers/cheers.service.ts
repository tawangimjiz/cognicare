import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { CHEER_MAX, CHEER_SHOW_DAYS, type CheerDto, type MyCheer } from '@cognicare/shared';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { DAY } from '../scoring/dates';
import { AccessService } from '../users/access.service';

const LIST_LIMIT = 20;
const include = { author: { select: { fullName: true } } } as const;
type Row = { id: string; authorId: string; text: string; createdAt: Date; author: { fullName: string } };
const toDto = (actor: AuthUser, r: Row): CheerDto => ({
  id: r.id, text: r.text, authorName: r.author.fullName, createdAt: r.createdAt.toISOString(), mine: r.authorId === actor.id,
});

/** Messages from a linked caregiver or the assigned doctor; the patient sees the latest one on the home page. */
@Injectable()
export class CheersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  async send(actor: AuthUser, patientId: string, text: string, ip: string | null): Promise<CheerDto> {
    await this.access.assertCanAccessPatient(actor, patientId);
    const t = text.trim();
    if (!t || t.length > CHEER_MAX) throw new BadRequestException('ข้อความต้องมี 1 ถึง 140 ตัวอักษร');
    const row = await this.prisma.cheerMessage.create({ data: { patientId, authorId: actor.id, text: t }, include });
    // the text stays out of the audit log
    await this.audit.log({ actor, action: 'cheer.sent', patientId, ip, metadata: { cheerId: row.id } });
    return toDto(actor, row);
  }

  async list(actor: AuthUser, patientId: string): Promise<CheerDto[]> {
    await this.access.assertCanAccessPatient(actor, patientId);
    const rows = await this.prisma.cheerMessage.findMany({ where: { patientId }, orderBy: { createdAt: 'desc' }, take: LIST_LIMIT, include });
    return rows.map((r) => toDto(actor, r));
  }

  /** Only the author; anyone else gets 404 so other people's messages are not confirmed to exist. */
  async remove(actor: AuthUser, patientId: string, cheerId: string, ip: string | null): Promise<void> {
    await this.access.assertCanAccessPatient(actor, patientId);
    const row = await this.prisma.cheerMessage.findFirst({ where: { id: cheerId, patientId, authorId: actor.id } });
    if (!row) throw new NotFoundException();
    await this.prisma.cheerMessage.delete({ where: { id: row.id } });
    await this.audit.log({ actor, action: 'cheer.deleted', patientId, ip, metadata: { cheerId: row.id } });
  }

  async mine(patientId: string, now = new Date()): Promise<MyCheer | null> {
    const row = await this.prisma.cheerMessage.findFirst({
      where: { patientId, createdAt: { gte: new Date(now.getTime() - CHEER_SHOW_DAYS * DAY) } }, orderBy: { createdAt: 'desc' }, include,
    });
    return row && { text: row.text, authorName: row.author.fullName, at: row.createdAt.toISOString() };
  }
}
