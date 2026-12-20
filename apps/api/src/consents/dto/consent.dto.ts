import { Equals, IsIn, IsString } from 'class-validator';
import type { ConsentType } from '@cognicare/shared';

export class GrantConsentDto {
  @IsIn(['gameplay_data', 'research', 'camera_identity']) type!: ConsentType;
  @IsString() version!: string;
}

/** Paper consent recorded by a doctor covers gameplay only; research and camera consent are the patient's own choice. */
export class GrantConsentOnBehalfDto {
  @IsIn(['gameplay_data']) type!: 'gameplay_data';
  @IsString() version!: string;
  @Equals(true) paperSigned!: true;
}
