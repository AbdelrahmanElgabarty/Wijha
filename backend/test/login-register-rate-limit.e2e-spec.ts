import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { getConnectionToken, MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Connection } from 'mongoose';
import request from 'supertest';
import { AUTH_ROUTE_LIMITS, authRouteLimitsFromEnv, DEFAULT_LOGIN_RATE_LIMIT as LOGIN_RATE_LIMIT, DEFAULT_REGISTER_RATE_LIMIT as REGISTER_RATE_LIMIT } from '../src/auth/auth-rate-limit';
import { AuthModule } from '../src/auth/auth.module';
import configuration from '../src/config/configuration';
import { EMAIL_SENDER } from '../src/email/email-sender';
import { FakeEmailSender } from '../src/email/fake-email-sender';
import { setupApp } from '../src/setup-app';
import { TEST_ACCESS_SECRET, TEST_REFRESH_SECRET } from './helpers/auth-test-app';

/** m9 (full develop test): login and register are limited per IP, with the default limits, apart from each other. */
describe('login and register rate limiting (e2e)', () => {
  let mongo: MongoMemoryServer;
  let app: INestApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    process.env.JWT_ACCESS_SECRET = TEST_ACCESS_SECRET;
    process.env.JWT_REFRESH_SECRET = TEST_REFRESH_SECRET;
    process.env.COOKIE_SECURE = 'false';
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [configuration] }), MongooseModule.forRoot(mongo.getUri(), { dbName: 'loginrl' }), AuthModule],
    })
      .overrideProvider(EMAIL_SENDER)
      .useValue(new FakeEmailSender())
      // The e2e setup raises the limits for every other suite; this one checks the production defaults.
      .overrideProvider(AUTH_ROUTE_LIMITS)
      .useValue(authRouteLimitsFromEnv({}))
      .compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.listen(0, '127.0.0.1');
    await app.get<Connection>(getConnectionToken()).model('User').init();
  }, 180_000);
  afterAll(async () => {
    await app?.close();
    await mongo?.stop();
  });

  it(`allows ${REGISTER_RATE_LIMIT} registrations from one IP, then answers 429 with Retry-After`, async () => {
    for (let i = 0; i < REGISTER_RATE_LIMIT; i++) {
      await http().post('/api/auth/register').send({ name: 'Ali', email: `rl${i}@example.com`, password: 'Passw0rdOK', acceptTerms: true }).expect(201);
    }
    const res = await http().post('/api/auth/register').send({ name: 'Ali', email: 'one-more@example.com', password: 'Passw0rdOK', acceptTerms: true }).expect(429);
    expect(res.body).toMatchObject({ statusCode: 429, message: 'Too many requests. Try again later.' });
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });

  it(`counts login apart from register: ${LOGIN_RATE_LIMIT} attempts across many emails, then 429 whatever the email`, async () => {
    // The register limit above is used up; login has its own counter.
    await http().post('/api/auth/login').send({ email: 'rl0@example.com', password: 'Passw0rdOK' }).expect(200);
    for (let i = 1; i < LOGIN_RATE_LIMIT; i++) {
      await http().post('/api/auth/login').send({ email: `nobody${i}@example.com`, password: 'WrongPass1' }).expect(401);
    }
    const res = await http().post('/api/auth/login').send({ email: 'rl0@example.com', password: 'Passw0rdOK' }).expect(429);
    expect(res.body.statusCode).toBe(429);
    expect(res.headers['set-cookie']).toBeUndefined();
  });
});
