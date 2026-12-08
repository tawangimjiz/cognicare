import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ASSESSMENT_MAX_SCORE, type AssessmentDto, type AssessmentTool, type CreateAssessmentBody } from '@cognicare/shared';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { DAY, dayIndex } from '../scoring/dates';
import { AccessService } from '../users/access.service';

const DELETE_WINDOW_MS = DAY;
const isoDate = (d: Date) => d.toISOString().slice(0, 10);

/** Business rules the DTO cannot express. assessed_at is a DATE stored as UTC midnight. */
export function resolveAssessment(b: CreateAssessmentBody, now = new Date()) {
  const fixed = b.tool === 'other' ? undefined : ASSESSMENT_MAX_SCORE[b.tool];
  if (fixed === undefined && b.maxScore === undefined) throw new BadRequestException('กรุณาระบุคะแนนเต็มของแบบประเมินอื่น');
  if (fixed !== undefined && b.maxScore !== undefined && b.maxScore !== fixed) {
    throw new BadRequestException(`คะแนนเต็มของ ${b.tool} คือ ${fixed}`);
  }
  const maxScore = fixed ?? b.maxScore!;
  if (b.score > maxScore) throw new BadRequestException('คะแนนต้องไม่เกินคะแนนเต็ม');
  if (b.assessedAt > isoDate(new Date(dayIndex(now) * DAY))) throw new BadRequestException('วันที่ประเมินต้องไม่เป็นวันในอนาคต');
  const note = b.note?.trim() || null;
  return { tool: b.tool, score: b.score, maxScore, assessedAt: new Date(`${b.assessedAt}T00:00:00Z`), note };
}

type Row = {
  id: string; tool: string; score: number; maxScore: number; assessedAt: Date; assessorId: string;
  assessor: { fullName: string } | null; note: string | null; createdAt: Date;
};
const canDelete = (actor: AuthUser, r: Pick<Row, 'assessorId' | 'createdAt'>, now: Date) =>
  actor.role === 'doctor' && r.assessorId === actor.id && now.getTime() - r.createdAt.getTime() < DELETE_WINDOW_MS;
const toDto = (actor: AuthUser, r: Row, now: Date): AssessmentDto => ({
  id: r.id, tool: r.tool as AssessmentTool, score: r.score, maxScore: r.maxScore, assessedAt: isoDate(r.assessedAt),
  note: r.note, assessorName: r.assessor?.fullName ?? null, createdAt: r.createdAt.toISOString(), canDelete: canDelete(actor, r, now),
});
const include = { assessor: { select: { fullName: true } } } as const;

@Injectable()
export class AssessmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  async create(actor: AuthUser, patientId: string, body: CreateAssessmentBody, ip: string | null, now = new Date()): Promise<AssessmentDto> {
    if (actor.role !== 'doctor') throw new ForbiddenException();
    await this.access.assertCanAccessPatient(actor, patientId);
    const data = resolveAssessment(body, now);
    const row = await this.prisma.clinicalAssessment.create({ data: { ...data, patientId, assessorId: actor.id }, include });
    await this.audit.log({ actor, action: 'patient.assessment.create', patientId, ip, metadata: { assessmentId: row.id, tool: row.tool } });
    return toDto(actor, row, now);
  }

  async list(actor: AuthUser, patientId: string, ip: string | null, now = new Date()): Promise<AssessmentDto[]> {
    await this.access.assertCanAccessPatient(actor, patientId);
    const rows = await this.prisma.clinicalAssessment.findMany({
      where: { patientId }, orderBy: [{ assessedAt: 'desc' }, { createdAt: 'desc' }], include,
    });
    await this.audit.log({ actor, action: 'patient.assessment.view', patientId, ip, metadata: { count: rows.length } });
    return rows.map((r) => toDto(actor, r, now));
  }

  async remove(actor: AuthUser, patientId: string, assessmentId: string, ip: string | null, now = new Date()): Promise<void> {
    await this.access.assertCanAccessPatient(actor, patientId);
    const row = await this.prisma.clinicalAssessment.findFirst({ where: { id: assessmentId, patientId } });
    if (!row) throw new NotFoundException();
    if (!canDelete(actor, row, now)) throw new ForbiddenException('ลบได้เฉพาะผู้บันทึก ภายใน 24 ชั่วโมงหลังบันทึก');
    await this.prisma.clinicalAssessment.delete({ where: { id: row.id } });
    await this.audit.log({ actor, action: 'patient.assessment.delete', patientId, ip, metadata: { assessmentId: row.id, tool: row.tool } });
  }
}
