import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ConsentsModule } from '../consents/consents.module';
import { ResearchController } from './research.controller';
import { ResearchService } from './research.service';

@Module({
  imports: [AuthModule, ConsentsModule],
  controllers: [ResearchController],
  providers: [ResearchService],
})
export class ResearchModule {}
