import { ValidationPipe } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { Logger } from 'nestjs-pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module';
import { AllExceptionsFilter } from '../../src/common/filters/all-exceptions.filter';
import { ResponseInterceptor } from '../../src/common/interceptors/response.interceptor';
import type { INestApplication } from '@nestjs/common';

/**
 * Full-stack e2e test: boots the real AppModule (real Prisma/Redis/BullMQ
 * connections — no mocks) the same way main.ts does, minus the network
 * listener. Requires live PostgreSQL + Redis per the repository-root .env.
 */
describe('Application bootstrap (e2e — requires live PostgreSQL and Redis)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useLogger(app.get(Logger));
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    app.useGlobalFilters(new AllExceptionsFilter());
    app.useGlobalInterceptors(new ResponseInterceptor());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('starts the Nest application successfully', () => {
    expect(app).toBeDefined();
  });

  it('GET /api/v1/health returns a liveness envelope without checking dependencies', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/health').expect(200);

    expect(response.body).toMatchObject({
      success: true,
      data: { status: 'ok' },
    });
    expect(response.body.meta.requestId).toBeTruthy();
  });

  it('GET /api/v1/ready verifies PostgreSQL and Redis connectivity', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/ready').expect(200);

    expect(response.body.data.status).toBe('ok');
    expect(response.body.data.info.postgres.status).toBe('up');
    expect(response.body.data.info.redis.status).toBe('up');
  });

  it('returns the standard error envelope for an unknown route', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/does-not-exist').expect(404);

    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBeDefined();
    expect(response.body.meta.requestId).toBeTruthy();
  });

  it('propagates an incoming X-Request-Id header into the response and body', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('X-Request-Id', 'fixed-test-id')
      .expect(200);

    expect(response.headers['x-request-id']).toBe('fixed-test-id');
    expect(response.body.meta.requestId).toBe('fixed-test-id');
  });
});

describe('Graceful shutdown (e2e — requires live PostgreSQL and Redis)', () => {
  it('closes a freshly booted application without throwing', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const shutdownApp = moduleRef.createNestApplication();
    shutdownApp.enableShutdownHooks();
    await shutdownApp.init();

    await expect(shutdownApp.close()).resolves.not.toThrow();
  });
});
