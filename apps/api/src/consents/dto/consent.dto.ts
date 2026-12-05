import { Equals, IsIn, IsString } from 'class-validator';
import type { ConsentType } from '@cognicare/shared';

export class GrantConsentDto {
  @IsIn(['gameplay_data']) type!: ConsentType;
  @IsString() version!: string;
}

export class GrantConsentOnBehalfDto extends GrantConsentDto {
  @Equals(true) paperSigned!: true;
}
