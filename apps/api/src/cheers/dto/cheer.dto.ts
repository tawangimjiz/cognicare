import { IsString } from 'class-validator';
import type { CreateCheerBody } from '@cognicare/shared';

/** Length is checked after trimming, in the service. */
export class CreateCheerDto implements CreateCheerBody {
  @IsString() text!: string;
}
