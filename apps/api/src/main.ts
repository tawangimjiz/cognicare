import './env';
import 'reflect-metadata';
import { BadRequestException, Logger, ValidationPipe } from '@nestjs/common';
import type { ValidationError } from 'class-validator';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';

// "scores.0.meanReactionTimeMs: ... must be an integer number" — rule text only, never the submitted value.
function validationMessages(errors: ValidationError[], path = ''): string[] {
  return errors.flatMap((e) => [
    ...Object.values(e.constraints ?? {}).map((c) => `${path}${e.property}: ${c}`),
    ...validationMessages(e.children ?? [], `${path}${e.property}.`),
  ]);
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Default 100kb is below a legitimate session end (500 events with data + 32KB metrics ~= 120KB+).
  app.useBodyParser('json', { limit: '512kb' });
  app.setGlobalPrefix('api');
  // behind the web app's /api proxy on the same machine, req.ip (login limits, audit log) is the visitor, not the proxy
  app.set('trust proxy', 'loopback');
  // Content-Disposition exposed so the web app can read the research CSV filename
  app.enableCors({ origin: process.env.WEB_ORIGIN ?? 'http://localhost:3000', exposedHeaders: ['Content-Disposition'] });
  // Rejected game results are otherwise invisible (the outbox drops them); log which rule failed.
  const log = new Logger('Validation');
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true, forbidNonWhitelisted: true, transform: true,
    exceptionFactory: (errors) => {
      const messages = validationMessages(errors);
      log.warn(messages.join(' | '));
      return new BadRequestException(messages);
    },
  }));
  await app.listen(process.env.PORT ?? 4000);
}
bootstrap();
