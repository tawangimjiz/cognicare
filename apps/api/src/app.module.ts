import { Module } from '@nestjs/common';
import { AssessmentsModule } from './assessments/assessments.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { CheersModule } from './cheers/cheers.module';
import { ConsentsModule } from './consents/consents.module';
import { GamesModule } from './games/games.module';
import { HealthController } from './health/health.controller';
import { LeaderboardModule } from './leaderboard/leaderboard.module';
import { PatientAuthModule } from './patient-auth/patient-auth.module';
import { PatientAccessModule } from './patient-access/patient-access.module';
import { PatientsModule } from './patients/patients.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProgressModule } from './progress/progress.module';
import { RedisModule } from './redis/redis.module';
import { ResearchModule } from './research/research.module';
import { SessionsModule } from './sessions/sessions.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    PrismaModule, RedisModule, AuditModule,
    AuthModule, UsersModule, GamesModule,
    SessionsModule, ProgressModule, PatientsModule, LeaderboardModule, PatientAuthModule, PatientAccessModule,
    ConsentsModule, AssessmentsModule, ResearchModule, CheersModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
