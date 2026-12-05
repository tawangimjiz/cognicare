import { Module } from '@nestjs/common';
import { PatientAuthModule } from '../patient-auth/patient-auth.module';
import { UsersModule } from '../users/users.module';
import { PatientAccessController } from './patient-access.controller';
import { PatientAccessService } from './patient-access.service';

@Module({
  imports: [PatientAuthModule, UsersModule],
  controllers: [PatientAccessController],
  providers: [PatientAccessService],
})
export class PatientAccessModule {}
