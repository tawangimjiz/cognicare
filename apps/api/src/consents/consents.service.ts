import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  CURRENT_CONSENT_VERSION, CURRENT_RESEARCH_CONSENT_VERSION, CURRENT_CAMERA_CONSENT_VERSION, type ConsentRecord, type ConsentState, type ConsentStatus, type ConsentType, type Role,
} from '@cognicare/shared';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';

const VERSION: Record<ConsentType, string> = { gameplay_data: CURRENT_CONSENT_VERSION, research: CURRENT_RESEARCH_CONSENT_VERSION, camera_identity: CURRENT_CAMERA_CONSENT_VERSION };
const ACTIONS = {
  gameplay_data: { granted: 'consent.granted', revoked: 'consent.revoked' },
  research: { granted: 'consent.research.granted', revoked: 'consent.research.revoked' },
  camera_identity: { granted: 'consent.camera.granted', revoked: 'consent.camera.revoked' },
} as const;

@Injectable()
export class ConsentsService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  private latest(patientId: string, type: ConsentType) {
    return this.prisma.consent.findFirst({ where: { patientId, type }, orderBy: { consentedAt: 'desc' } });
  }

  async hasActive(patientId: string, type: ConsentType = 'gameplay_data'): Promise<boolean> {
    const c = await this.latest(patientId, type);
    return !!c && !c.revokedAt && c.version === VERSION[type];
  }

  private async state(patientId: string, type: ConsentType): Promise<ConsentState | null> {
    const c = await this.latest(patientId, type);
    return c ? { active: !c.revokedAt && c.version === VERSION[type], version: c.version, consentedAt: c.consentedAt.toISOString() } : null;
  }

  async statusFor(patientId: string): Promise<ConsentStatus> {
    return {
      gameplay: await this.state(patientId, 'gameplay_data'),
      currentVersion: CURRENT_CONSENT_VERSION,
      research: await this.state(patientId, 'research'),
      researchVersion: CURRENT_RESEARCH_CONSENT_VERSION,
      camera: await this.state(patientId, 'camera_identity'),
      cameraVersion: CURRENT_CAMERA_CONSENT_VERSION,
    };
  }

  /** Patients whose latest consent of this type is the current version and not revoked. */
  async activePatientIds(type: ConsentType): Promise<string[]> {
    const rows = await this.prisma.consent.findMany({
      where: { type }, orderBy: { consentedAt: 'desc' }, select: { patientId: true, version: true, revokedAt: true },
    });
    const latest = new Map<string, (typeof rows)[number]>();
    for (const r of rows) if (!latest.has(r.patientId)) latest.set(r.patientId, r);
    return [...latest.values()].filter((r) => !r.revokedAt && r.version === VERSION[type]).map((r) => r.patientId);
  }

  async grant(actor: AuthUser, patientId: string, type: ConsentType, version: string): Promise<void> {
    if (version !== VERSION[type]) throw new BadRequestException('ฉบับความยินยอมไม่ใช่ฉบับปัจจุบัน');
    if (await this.hasActive(patientId, type)) return;
    await this.prisma.consent.create({ data: { patientId, type, version, consentedById: actor.id } });
    await this.audit.log({
      actor, action: ACTIONS[type].granted, patientId, metadata: { version, onBehalf: actor.id !== patientId },
    });
  }

  async revoke(actor: AuthUser, patientId: string, type: ConsentType): Promise<void> {
    const active = await this.prisma.consent.findFirst({
      where: { patientId, type, revokedAt: null }, orderBy: { consentedAt: 'desc' },
    });
    if (!active) throw new NotFoundException('ไม่พบความยินยอมที่ใช้งานอยู่');
    await this.prisma.consent.update({ where: { id: active.id }, data: { revokedAt: new Date(), revokedById: actor.id } });
    await this.audit.log({
      actor, action: ACTIONS[type].revoked, patientId, metadata: { version: active.version, onBehalf: actor.id !== patientId },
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
