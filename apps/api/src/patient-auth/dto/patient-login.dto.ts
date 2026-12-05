import { IsString, Matches, MaxLength } from 'class-validator';

export class PinLoginDto {
  @IsString() @MaxLength(40) hn!: string;
  @Matches(/^\d{4}$/) pin!: string;
}

export class CardLoginDto {
  @Matches(/^[A-Za-z0-9_-]{43}$/) token!: string;
}
