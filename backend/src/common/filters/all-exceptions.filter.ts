import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { ApiErrorResponse } from '../dto/api-response.dto';

/**
 * Single place every unhandled error in the application passes through, so
 * the API's error shape is identical whether it came from a validation
 * pipe, a guard, a thrown HttpException, or an unexpected bug. Never leaks
 * stack traces or infrastructure details to the client.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const { status, code, message, details } = this.resolve(exception);

    const body: ApiErrorResponse = {
      success: false,
      error: { code, message, details },
      meta: {
        requestId: String(request.id ?? 'unknown'),
        timestamp: new Date().toISOString(),
      },
    };

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(
        `Unhandled exception on ${request.method} ${request.url}: ${message}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    }

    response.status(status).json(body);
  }

  private resolve(exception: unknown): {
    status: number;
    code: string;
    message: string;
    details?: unknown;
  } {
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const payload = exception.getResponse();

      if (typeof payload === 'string') {
        return { status, code: HttpStatus[status] ?? 'ERROR', message: payload };
      }

      const { message, error, ...rest } = payload as Record<string, unknown>;
      const resolvedMessage = Array.isArray(message)
        ? message.join('; ')
        : ((message as string) ?? exception.message);

      return {
        status,
        code:
          typeof error === 'string'
            ? error.toUpperCase().replace(/\s+/g, '_')
            : (HttpStatus[status] ?? 'ERROR'),
        message: resolvedMessage,
        details: Array.isArray(message) ? message : Object.keys(rest).length ? rest : undefined,
      };
    }

    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred.',
    };
  }
}
