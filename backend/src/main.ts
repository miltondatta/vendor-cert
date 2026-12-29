import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';

async function bootstrap(): Promise<void> {
  // `rawBody: true` — Milestone 12 §7/§8's webhook signature verification
  // must hash the exact bytes a payment gateway sent, not a re-serialized
  // copy of the parsed JSON (re-serializing can reorder keys/whitespace
  // and silently break an HMAC). Nest preserves the original buffer on
  // `req.rawBody` only when this flag is set.
  const app = await NestFactory.create(AppModule, { bufferLogs: true, rawBody: true });

  const config = app.get(ConfigService);
  const logger = app.get(Logger);
  app.useLogger(logger);

  const apiPrefix = config.get<string>('app.apiPrefix') ?? 'api/v1';
  app.setGlobalPrefix(apiPrefix);

  app.use(helmet());

  app.enableCors({
    origin: config.get<string>('app.corsOrigin'),
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalInterceptors(new ResponseInterceptor());

  // The full list of endpoints is for developers, not for the public internet.
  const docs = config.get<string>('app.nodeEnv') !== 'production';
  if (docs) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Vendor Certification Platform API')
      .setDescription(
        'Backend foundation (Milestone 02) plus authentication, RBAC and tenant isolation ' +
          '(Milestone 03): Keycloak-issued Bearer tokens, Platform/Academy/Corporate/Candidate ' +
          'roles, and PostgreSQL Row-Level Security. Business-domain endpoints are added in later ' +
          'milestones; see docs/backend/API_SPECIFICATION.md for the full planned surface.',
      )
      .setVersion('0.2.0')
      .addBearerAuth()
      .build();
    const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup(`${apiPrefix}/docs`, app, swaggerDocument);
  }

  app.enableShutdownHooks();

  const port = config.get<number>('app.port') ?? 3001;
  await app.listen(port);

  logger.log(`API listening on port ${port} (prefix: /${apiPrefix})`, 'Bootstrap');
  if (docs) logger.log(`Swagger docs at /${apiPrefix}/docs`, 'Bootstrap');
}

bootstrap().catch((error) => {
  console.error('Fatal error during application bootstrap', error);
  process.exit(1);
});
