import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { encryptHn, hashHn } from '../src/patient-auth/hn-crypto';

describe('Patient login (e2e)', () => {
  let app: INestApplication;
  const prisma = new PrismaClient();
  const http = () => request(app.getHttpServer());
  let userId: string | undefined;

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
  });
  afterAll(async () => {
    try {
      if (userId) await prisma.user.delete({ where: { id: userId } });
    } finally {
      await prisma.$disconnect();
      await app.close();
    }
  });

  it('logs in with DEMO0001 / 2468, also as " demo 0001 "', async () => {
    for (const hn of ['DEMO0001', ' demo 0001 ']) {
      const r = await http().post('/api/auth/patient/pin').send({ hn, pin: '2468' }).expect(200);
      expect(r.body.user.role).toBe('patient');
      expect(r.body.accessToken).toBeTruthy();
    }
  });

  it('locks after 5 failures and stays locked for correct PIN', async () => {
    const hn = `E2E-${Date.now()}`;
    const u = await prisma.user.create({
      data: {
        role: 'patient', fullName: 'E2E Lock',
        patientProfile: { create: { hnEncrypted: encryptHn(hn), hnHash: hashHn(hn), pinHash: await bcrypt.hash('2468', 4) } },
      },
    });
    userId = u.id;
    for (let i = 0; i < 4; i++) {
      await http().post('/api/auth/patient/pin').send({ hn, pin: '1357' }).expect(401);
    }
    const last = await http().post('/api/auth/patient/pin').send({ hn, pin: '1357' }).expect(423);
    expect(last.body.lockedUntil).toEqual(expect.any(String));
    expect(last.body.statusCode).toBe(423);
    await http().post('/api/auth/patient/pin').send({ hn, pin: '2468' }).expect(423);
  });

  it('card login rejects malformed token with 400 and unknown with 401', async () => {
    await http().post('/api/auth/patient/card').send({ token: 'short' }).expect(400);
    await http().post('/api/auth/patient/card').send({ token: 'A'.repeat(43) }).expect(401);
  });
});
