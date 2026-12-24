import { IsBoolean, IsEmail, IsISO8601, IsOptional, IsString, Length, MaxLength } from 'class-validator';

export class SetPinDto {
  @IsString() @MaxLength(10) pin!: string;
}

export class SetHnDto {
  @IsString() @MaxLength(40) hn!: string;
}

export class CreatePatientDto {
  @IsString() @Length(1, 120) fullName!: string;
  @IsString() @MaxLength(40) hn!: string;
  @IsOptional() @IsISO8601({ strict: true }) dateOfBirth?: string;
  @IsOptional() @IsEmail() caregiverEmail?: string;
  @IsOptional() @IsString() @MaxLength(40) relationship?: string;
  @IsOptional() @IsBoolean() paperConsent?: boolean;
}
