import { Injectable } from '@nestjs/common';
import type { AuditEntry, Role } from '@cognicare/shared';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AUDIT_LABEL_TH, type AuditAction } from './audit-actions';

export interface AuditLogInput {
  // AuthUser is assignable; a patient logging in is the actor of their own login.
  actor: { id: string; role: Role } | null;
  action: AuditAction;
  patientId?: string | null;
  ip?: string | null;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  // No catch: if the audit write fails the caller's request must fail too (fail closed).
  async log(e: AuditLogInput): Promise<void> {
    await this.prisma.auditLog.create({
      data: {
        actorId: e.actor?.id ?? null,
        actorRole: e.actor?.role ?? null,
        action: e.action,
        patientId: e.patientId ?? null,
        ip: e.ip ?? null,
        metadata: (e.metadata ?? {}) as Prisma.InputJsonObject,
      },
    });
  }

  async forPatient(patientId: string, limit: number): Promise<AuditEntry[]> {
    const take = Math.min(100, Math.max(1, limit));
    const rows = await this.prisma.auditLog.findMany({
      where: { patientId },
      orderBy: { createdAt: 'desc' },
      take,
    });
    const ids = [...new Set(rows.map((r) => r.actorId).filter((id): id is string => !!id))];
    const users = ids.length
      ? await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true } })
      : [];
    const names = new Map(users.map((u) => [u.id, u.fullName]));
    return rows.map((r) => ({
      at: r.createdAt.toISOString(),
      actorName: r.actorId ? (names.get(r.actorId) ?? null) : null,
      actorRole: (r.actorRole as Role | null) ?? null,
      action: AUDIT_LABEL_TH[r.action as AuditAction] ?? r.action,
    }));
  }
}
