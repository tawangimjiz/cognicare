import { Body, Controller, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { AuthResponse } from '@cognicare/shared';
import { CardLoginDto, PinLoginDto } from './dto/patient-login.dto';
import { PatientAuthService } from './patient-auth.service';
import { positiveInt } from './positive-int';

// Decorator args evaluate at import time: PATIENT_LOGIN_THROTTLE_LIMIT must be set before this file is imported.
const THROTTLE = { default: { limit: positiveInt(process.env.PATIENT_LOGIN_THROTTLE_LIMIT, 10), ttl: 60_000 } };

@Controller('auth/patient')
@UseGuards(ThrottlerGuard)
export class PatientAuthController {
  constructor(private readonly svc: PatientAuthService) {}

  @Post('pin')
  @HttpCode(200)
  @Throttle(THROTTLE)
  pin(@Body() dto: PinLoginDto, @Req() req: { ip?: string }): Promise<AuthResponse> {
    return this.svc.loginWithPin(dto, req.ip ?? null);
  }

  @Post('card')
  @HttpCode(200)
  @Throttle(THROTTLE)
  card(@Body() dto: CardLoginDto, @Req() req: { ip?: string }): Promise<AuthResponse> {
    return this.svc.loginWithCard(dto, req.ip ?? null);
  }
}
