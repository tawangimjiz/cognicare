import { IsIn, IsISO8601, IsNumber, IsOptional, IsPositive, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { ASSESSMENT_NOTE_MAX, ASSESSMENT_TOOLS, type AssessmentTool, type CreateAssessmentBody } from '@cognicare/shared';

const NUM = { allowNaN: false, allowInfinity: false } as const;

export class CreateAssessmentDto implements CreateAssessmentBody {
  @IsIn(ASSESSMENT_TOOLS) tool!: AssessmentTool;
  @IsNumber(NUM) @Min(0) @Max(1000) score!: number;
  @IsOptional() @IsNumber(NUM) @IsPositive() @Max(1000) maxScore?: number;
  // date only; strict ISO rejects impossible dates such as 2026-02-30
  @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsISO8601({ strict: true }) assessedAt!: string;
  @IsOptional() @IsString() @MaxLength(ASSESSMENT_NOTE_MAX) note?: string;
}
