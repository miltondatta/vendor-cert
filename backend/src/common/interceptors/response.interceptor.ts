import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { Request } from 'express';
import { Observable, map } from 'rxjs';
import type { ApiSuccessResponse } from '../dto/api-response.dto';

const INTERNAL: ReadonlySet<string> = new Set(['invitationTokenHash']);

function withoutInternal(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutInternal);
  // Dates, decimals, buffers and streams stay as they are.
  if (value === null || typeof value !== 'object') return value;
  if (Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !INTERNAL.has(key))
      .map(([key, inner]) => [key, withoutInternal(inner)]),
  );
}

/**
 * Wraps every successful controller return value in the platform's standard
 * envelope: { success, data, meta }. Errors are handled separately by
 * AllExceptionsFilter so the two always agree on the `meta` shape.
 * Fields in INTERNAL are stored only for the server and leave no endpoint.
 */
@Injectable()
export class ResponseInterceptor<T> implements NestInterceptor<T, ApiSuccessResponse<T>> {
  intercept(context: ExecutionContext, next: CallHandler<T>): Observable<ApiSuccessResponse<T>> {
    const request = context.switchToHttp().getRequest<Request>();

    return next.handle().pipe(
      map((data) => ({
        success: true as const,
        data: withoutInternal(data) as T,
        meta: {
          requestId: String(request.id ?? 'unknown'),
          timestamp: new Date().toISOString(),
        },
      })),
    );
  }
}
