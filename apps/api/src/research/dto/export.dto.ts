import { IsIn } from 'class-validator';
import type { ResearchDataset } from '@cognicare/shared';

export class ResearchExportQuery {
  @IsIn(['sessions', 'assessments']) dataset!: ResearchDataset;
}
