import { IsString, MaxLength } from 'class-validator';

export class SetPinDto {
  @IsString() @MaxLength(10) pin!: string;
}

export class SetHnDto {
  @IsString() @MaxLength(40) hn!: string;
}
