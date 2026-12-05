import { HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import type { AuthResponse, PatientCardLoginBody, PatientPinLoginBody } from '@cognicare/shared';
import * as bcrypt from 'bcryptjs';
import { AuditService } from '../audit/audit.service';
import { AuthService } from '../auth/auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { hashCardToken } from './card-token';
import { hashHn, normalizeHn } from './hn-crypto';
import { PinLockService } from './pin-lock.service';

const WRONG_PIN = 'HN หรือ PIN ไม่ถูกต้อง';
const BAD_CARD = 'บัตรนี้ใช้ไม่ได้แล้ว ขอบัตรใหม่จากผู้ดูแล';

@Injectable()
export class PatientAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lock: PinLockService,
    private readonly audit: AuditService,
    private readonly auth: AuthService,
  ) {}

  async loginWithPin(body: PatientPinLoginBody, ip: string | null): Promise<AuthResponse> {
    let hnHash: string;
    try {
      hnHash = hashHn(normalizeHn(body.hn));
    } catch {
      // Malformed HN: no hash to count against; answer exactly like a wrong PIN.
      await this.audit.log({ actor: null, action: 'patient.login.pin_failed', ip });
      throw new UnauthorizedException(WRONG_PIN);
    }

    const until = await this.lock.lockedUntil(hnHash);
    if (until) {
      await this.audit.log({ actor: null, action: 'patient.login.locked', ip });
      throw this.locked(until);
    }

    const profile = await this.prisma.patientProfile.findUnique({ where: { hnHash }, include: { user: true } });
    const ok = !!profile?.pinHash && (await bcrypt.compare(body.pin, profile.pinHash));
    if (!profile || !ok) {
      const { locked } = await this.lock.recordFailure(hnHash);
      await this.audit.log({ actor: null, action: 'patient.login.pin_failed', patientId: profile?.patientId, ip });
      if (locked) {
        const lockedUntil = (await this.lock.lockedUntil(hnHash)) ?? new Date();
        throw this.locked(lockedUntil);
      }
      throw new UnauthorizedException(WRONG_PIN);
    }

    await this.lock.clear(hnHash);
    await this.audit.log({ actor: null, action: 'patient.login.pin', patientId: profile.patientId, ip });
    return this.auth.issueFor({ ...profile.user, patientProfile: profile });
  }

  async loginWithCard(body: PatientCardLoginBody, ip: string | null): Promise<AuthResponse> {
    const profile = await this.prisma.patientProfile.findFirst({
      where: { qrTokenHash: hashCardToken(body.token), qrTokenRevokedAt: null },
      include: { user: true },
    });
    if (!profile) {
      await this.audit.log({ actor: null, action: 'patient.login.card_failed', ip });
      throw new UnauthorizedException(BAD_CARD);
    }
    await this.audit.log({ actor: null, action: 'patient.login.card', patientId: profile.patientId, ip });
    return this.auth.issueFor({ ...profile.user, patientProfile: profile });
  }

  private locked(lockedUntil: Date): HttpException {
    const minutes = Math.max(1, Math.ceil((lockedUntil.getTime() - Date.now()) / 60_000));
    return new HttpException(
      {
        statusCode: HttpStatus.LOCKED,
        message: `ใส่ PIN ผิดหลายครั้ง ลองใหม่ได้ในอีก ${minutes} นาที หรือให้ผู้ดูแลตั้ง PIN ใหม่`,
        lockedUntil: lockedUntil.toISOString(),
      },
      HttpStatus.LOCKED,
    );
  }
}
