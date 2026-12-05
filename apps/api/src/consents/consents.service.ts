import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { CURRENT_CONSENT_VERSION, type ConsentRecord, type ConsentStatus, type ConsentType, type Role } from '@cognicare/shared';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ConsentsService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  private latest(patientId: string, type: ConsentType) {
    return this.prisma.consent.findFirst({ where: { patientId, type }, orderBy: { consentedAt: 'desc' } });
  }

  async hasActive(patientId: string, type: ConsentType = 'gameplay_data'): Promise<boolean> {
    const c = await this.latest(patientId, type);
    return !!c && !c.revokedAt && c.version === CURRENT_CONSENT_VERSION;
  }

  async statusFor(patientId: string): Promise<ConsentStatus> {
    const c = await this.latest(patientId, 'gameplay_data');
    return {
      gameplay: c
        ? { active: !c.revokedAt && c.version === CURRENT_CONSENT_VERSION, version: c.version, consentedAt: c.consentedAt.toISOString() }
        : null,
      currentVersion: CURRENT_CONSENT_VERSION,
    };
  }

  async grant(actor: AuthUser, patientId: string, type: ConsentType, version: string): Promise<void> {
    if (version !== CURRENT_CONSENT_VERSION) throw new BadRequestException('ฉบับความยินยอมไม่ใช่ฉบับปัจจุบัน');
    if (await this.hasActive(patientId, type)) return;
    await this.prisma.consent.create({ data: { patientId, type, version, consentedById: actor.id } });
    await this.audit.log({
      actor, action: 'consent.granted', patientId, metadata: { version, onBehalf: actor.id !== patientId },
    });
  }

  async revoke(actor: AuthUser, patientId: string, type: ConsentType): Promise<void> {
    const active = await this.prisma.consent.findFirst({
      where: { patientId, type, revokedAt: null }, orderBy: { consentedAt: 'desc' },
    });
    if (!active) throw new NotFoundException('ไม่พบความยินยอมที่ใช้งานอยู่');
    await this.prisma.consent.update({ where: { id: active.id }, data: { revokedAt: new Date(), revokedById: actor.id } });
    await this.audit.log({
      actor, action: 'consent.revoked', patientId, metadata: { version: active.version, onBehalf: actor.id !== patientId },
    });
  }

  async history(_actor: AuthUser, patientId: string): Promise<ConsentRecord[]> {
    const rows = await this.prisma.consent.findMany({
      where: { patientId }, orderBy: { consentedAt: 'desc' },
      include: {
        consentedBy: { select: { id: true, fullName: true, role: true } },
        revokedBy: { select: { id: true, fullName: true } },
      },
    });
    return rows.map((r) => ({
      id: r.id, type: r.type as ConsentType, version: r.version, consentedAt: r.consentedAt.toISOString(),
      consentedBy: { id: r.consentedBy.id, name: r.consentedBy.fullName, role: r.consentedBy.role as Role },
      revokedAt: r.revokedAt ? r.revokedAt.toISOString() : null,
      revokedBy: r.revokedBy ? { id: r.revokedBy.id, name: r.revokedBy.fullName } : null,
    }));
  }
}
