import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PatientAuthController } from './patient-auth.controller';
import { PatientAuthService } from './patient-auth.service';
import { PinLockService } from './pin-lock.service';

@Module({
  imports: [AuthModule],
  controllers: [PatientAuthController],
  providers: [PatientAuthService, PinLockService],
  exports: [PinLockService],
})
export class PatientAuthModule {}
