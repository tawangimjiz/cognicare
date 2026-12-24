import { Transform, Type } from 'class-transformer';
import { ACCEPTED_DOMAIN_KEYS, CLIENT_VERSION_PATTERN, MAX_STREAM_BATCH, STREAM_EVENT_TYPES, identityProblems, type IdentityCounts } from '@cognicare/shared';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsISO8601, IsInt, IsNumber, IsObject, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateBy, ValidateIf, ValidateNested,
} from 'class-validator';

// Games compute times in floating point (e.g. One Back's mean RT over several answers); round to whole ms
// instead of rejecting the whole session. Non-numbers pass through unchanged so @IsInt still rejects them.
const RoundMs = () => Transform(({ value }) => (typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : value));

// The shared contract decides what is valid; its messages name fields only, never the submitted values.
const IsIdentityCounts = () => ValidateBy({
  name: 'identityCounts',
  validator: {
    validate: (value) => identityProblems(value).length === 0,
    defaultMessage: (args) => identityProblems(args?.value).join('; '),
  },
});

// A round left before anything was measured has no scores to send.
const HasScoresUnlessAbandoned = () => ValidateBy({
  name: 'hasScoresUnlessAbandoned',
  validator: {
    validate: (value, args) => value?.length !== 0 || (args?.object as EndSessionDto).status === 'abandoned',
    defaultMessage: () => 'scores may be empty only when status is abandoned',
  },
});

export class StartSessionDto {
  @IsString() gameId!: string;
  @IsInt() @Min(1) @Max(5) tier!: number;
  @IsOptional() @IsString() @MaxLength(64) @Matches(CLIENT_VERSION_PATTERN) clientVersion?: string;
}

export class ScoreInputDto {
  @IsIn(ACCEPTED_DOMAIN_KEYS as string[]) domain!: string;
  @IsNumber() @Min(0) rawScore!: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1) errorRate?: number;
  @IsOptional() @RoundMs() @IsInt() @Min(0) meanReactionTimeMs?: number;
}

export class SessionEventInputDto {
  @IsString() type!: string;
  @IsISO8601() at!: string;
  @IsOptional() @RoundMs() @IsInt() @Min(0) @Max(86_400_000) tMs?: number;
  @IsOptional() @IsNumber({ allowNaN: false, allowInfinity: false }) x?: number;
  @IsOptional() @IsNumber({ allowNaN: false, allowInfinity: false }) y?: number;
  @IsOptional() @IsInt() @Min(0) @Max(255) spotId?: number;
  @IsOptional() @RoundMs() @IsInt() @Min(0) reactionTimeMs?: number;
  @IsOptional() @IsObject() data?: Record<string, unknown>;
}

export class StreamEventDto {
  @IsUUID() clientEventId!: string;
  @IsIn(STREAM_EVENT_TYPES as readonly string[]) type!: string;
  @RoundMs() @IsInt() @Min(0) @Max(86_400_000) tMs!: number;
  @IsOptional() @IsNumber({ allowNaN: false, allowInfinity: false }) x?: number;
  @IsOptional() @IsNumber({ allowNaN: false, allowInfinity: false }) y?: number;
  @IsOptional() @IsInt() @Min(0) @Max(255) spotId?: number;
  @IsOptional() @RoundMs() @IsInt() @Min(0) reactionTimeMs?: number;
  @IsOptional() @IsObject() data?: Record<string, unknown>;
}

export class SessionEventsDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(MAX_STREAM_BATCH) @ValidateNested({ each: true }) @Type(() => StreamEventDto)
  events!: StreamEventDto[];
}

export class EndSessionDto {
  @IsIn(['completed', 'timed_out', 'out_of_mistakes', 'abandoned']) status!: string;
  @RoundMs() @IsInt() @Min(0) totalDurationMs!: number;
  @IsArray() @HasScoresUnlessAbandoned() @ArrayMaxSize(6) @ValidateNested({ each: true }) @Type(() => ScoreInputDto)
  scores!: ScoreInputDto[];
  @IsOptional() @IsArray() @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => SessionEventInputDto)
  events?: SessionEventInputDto[];
  @IsOptional() @IsObject() metrics?: Record<string, unknown>;
  // not @IsOptional: an explicit null is malformed, only a missing identity is fine
  @ValidateIf((o) => o.identity !== undefined) @IsIdentityCounts() identity?: IdentityCounts;
}
