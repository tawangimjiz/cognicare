import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { CheersController } from './cheers.controller';
import { CheersService } from './cheers.service';

@Module({
  imports: [UsersModule],
  controllers: [CheersController],
  providers: [CheersService],
})
export class CheersModule {}
