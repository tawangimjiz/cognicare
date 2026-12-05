import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { CURRENT_CONSENT_VERSION, isAllowedPin, type AuditEntry, type CreatePatientBody, type CredentialsStatus, type IssueCardResponse } from '@cognicare/shared';
import { normalizeEmail } from '../auth/credentials';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { AccessService } from '../users/access.service';
import { newCardToken } from '../patient-auth/card-token';
import { encryptHn, hashHn, hnLast4, normalizeHn } from '../patient-auth/hn-crypto';
import { PinLockService } from '../patient-auth/pin-lock.service';

@Injectable()
export class PatientAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly lock: PinLockService,
    private readonly audit_: AuditService,
  ) {}

  private async profileOf(actor: AuthUser, patientId: string) {
    await this.access.assertCanAccessPatient(actor, patientId);
    const p = await this.prisma.patientProfile.findUnique({ where: { patientId } });
    if (!p) throw new NotFoundException();
    return p;
  }

  async credentials(actor: AuthUser, patientId: string): Promise<CredentialsStatus> {
    const p = await this.profileOf(actor, patientId);
    const until = p.hnHash ? await this.lock.lockedUntil(p.hnHash) : null;
    await this.audit_.log({ actor, action: 'patient.credentials.view', patientId });
    return {
      hasHn: !!p.hnEncrypted,
      hnLast4: actor.role === 'doctor' && p.hnEncrypted ? hnLast4(p.hnEncrypted) : null,
      hasPin: !!p.pinHash,
      pinUpdatedAt: p.pinUpdatedAt?.toISOString() ?? null,
      cardActive: !!p.qrTokenHash && !p.qrTokenRevokedAt,
      cardIssuedAt: p.qrTokenIssuedAt?.toISOString() ?? null,
      locked: !!until,
      lockedUntil: until?.toISOString() ?? null,
    };
  }

  async setPin(actor: AuthUser, patientId: string, pin: string): Promise<void> {
    const p = await this.profileOf(actor, patientId);
    if (!isAllowedPin(pin)) {
      throw new BadRequestException('PIN ต้องเป็นตัวเลข 4 หลัก และไม่ใช่เลขซ้ำหรือเลขเรียง');
    }
    await this.prisma.patientProfile.update({
      where: { patientId },
      data: { pinHash: await bcrypt.hash(pin, 10), pinUpdatedAt: new Date() },
    });
    if (p.hnHash) await this.lock.clear(p.hnHash);
    await this.audit_.log({ actor, action: 'patient.credentials.pin_set', patientId });
  }

  async issueCard(actor: AuthUser, patientId: string): Promise<IssueCardResponse> {
    await this.profileOf(actor, patientId);
    const { token, hash } = newCardToken();
    const issuedAt = new Date();
    await this.prisma.patientProfile.update({
      where: { patientId },
      data: { qrTokenHash: hash, qrTokenIssuedAt: issuedAt, qrTokenRevokedAt: null },
    });
    await this.audit_.log({ actor, action: 'patient.credentials.card_issued', patientId });
    const origin = process.env.WEB_ORIGIN ?? 'http://localhost:3000';
    return { cardUrl: `${origin}/login/card#${token}`, issuedAt: issuedAt.toISOString() };
  }

  async revokeCard(actor: AuthUser, patientId: string): Promise<void> {
    await this.profileOf(actor, patientId);
    await this.prisma.patientProfile.update({ where: { patientId }, data: { qrTokenRevokedAt: new Date() } });
    await this.audit_.log({ actor, action: 'patient.credentials.card_revoked', patientId });
  }

  async setHn(actor: AuthUser, patientId: string, hn: string): Promise<void> {
    await this.profileOf(actor, patientId);
    const norm = normalizeHn(hn);
    try {
      await this.prisma.patientProfile.update({
        where: { patientId },
        data: { hnEncrypted: encryptHn(norm), hnHash: hashHn(norm) },
      });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw new ConflictException('HN นี้มีผู้ป่วยในระบบแล้ว');
      throw e;
    }
    await this.audit_.log({ actor, action: 'patient.credentials.hn_set', patientId });
  }

  async createPatient(actor: AuthUser, body: CreatePatientBody): Promise<{ patientId: string }> {
    const hn = normalizeHn(body.hn);
    let patientId: string;
    try {
      patientId = await this.prisma.$transaction(async (tx) => {
        let caregiverId: string | undefined;
        if (body.caregiverEmail) {
          const cg = await tx.user.findUnique({ where: { email: normalizeEmail(body.caregiverEmail) } });
          if (!cg || cg.role !== 'caregiver') throw new BadRequestException('ไม่พบบัญชีผู้ดูแลที่ใช้อีเมลนี้');
          caregiverId = cg.id;
        }
        const user = await tx.user.create({
          data: {
            role: 'patient',
            fullName: body.fullName.trim(),
            patientProfile: {
              create: {
                hnEncrypted: encryptHn(hn),
                hnHash: hashHn(hn),
                assignedDoctorId: actor.id,
                ...(body.dateOfBirth ? { dateOfBirth: new Date(body.dateOfBirth) } : {}),
              },
            },
          },
        });
        if (caregiverId) {
          await tx.caregiverLink.create({
            data: { caregiverId, patientId: user.id, relationship: body.relationship?.trim() || null },
          });
        }
        if (body.paperConsent) {
          await tx.consent.create({
            data: { patientId: user.id, type: 'gameplay_data', version: CURRENT_CONSENT_VERSION, consentedById: actor.id },
          });
        }
        return user.id;
      });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') {
        throw new ConflictException('HN นี้มีผู้ป่วยในระบบแล้ว');
      }
      throw e;
    }
    await this.audit_.log({
      actor, action: 'patient.created', patientId,
      metadata: { withCaregiver: !!body.caregiverEmail, paperConsent: !!body.paperConsent },
    });
    return { patientId };
  }

  async audit(actor: AuthUser, patientId: string, limit: number): Promise<AuditEntry[]> {
    await this.access.assertCanAccessPatient(actor, patientId);
    return this.audit_.forPatient(patientId, limit);
  }
}
