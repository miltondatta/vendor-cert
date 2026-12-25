import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LoggerModule as PinoLoggerModule, type Params } from 'nestjs-pino';
import { randomUUID } from 'node:crypto';

/**
 * Structured (pino) logging with request correlation-id propagation and
 * redaction of sensitive fields. pino-http is the single source of the
 * request id (`req.id`): it reads an incoming `X-Request-Id` header or
 * generates one, and every log line / response / error body reads that
 * same value — there is no separate correlation-id middleware to keep in
 * sync with it. Pretty-printing is enabled only outside production so
 * staging/production logs stay machine-parseable JSON lines.
 */
@Module({
  imports: [
    PinoLoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService): Params => {
        const nodeEnv = config.get<string>('app.nodeEnv');
        const isProd = nodeEnv === 'production';

        return {
          pinoHttp: {
            level: config.get<string>('app.logLevel') ?? 'info',
            genReqId: (req, res) => {
              const header = req.headers['x-request-id'];
              const incoming = Array.isArray(header) ? header[0] : header;
              const id = incoming && incoming.trim().length > 0 ? incoming : randomUUID();
              res.setHeader('x-request-id', id);
              return id;
            },
            redact: {
              paths: [
                'req.headers.authorization',
                'req.headers.cookie',
                'req.body.password',
                'req.body.token',
                'req.body.refreshToken',
                'req.body.secret',
                '*.password',
                '*.secret',
                '*.clientSecret',
                '*.accessToken',
                '*.refreshToken',
              ],
              censor: '[REDACTED]',
            },
            transport: isProd
              ? undefined
              : {
                  target: 'pino-pretty',
                  options: {
                    singleLine: true,
                    colorize: true,
                    translateTime: 'HH:MM:ss.l',
                  },
                },
            serializers: {
              req: (req) => ({ id: req.id, method: req.method, url: req.url }),
              res: (res) => ({ statusCode: res.statusCode }),
            },
          },
        };
      },
    }),
  ],
  exports: [PinoLoggerModule],
})
export class LoggerModule {}
