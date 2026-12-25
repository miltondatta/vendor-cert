import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { Request } from 'express';
import { Observable, map } from 'rxjs';
import type { ApiSuccessResponse } from '../dto/api-response.dto';

/**
 * Wraps every successful controller return value in the platform's standard
 * envelope: { success, data, meta }. Errors are handled separately by
 * AllExceptionsFilter so the two always agree on the `meta` shape.
 */
@Injectable()
export class ResponseInterceptor<T> implements NestInterceptor<T, ApiSuccessResponse<T>> {
  intercept(context: ExecutionContext, next: CallHandler<T>): Observable<ApiSuccessResponse<T>> {
    const request = context.switchToHttp().getRequest<Request>();

    return next.handle().pipe(
      map((data) => ({
        success: true as const,
        data,
        meta: {
          requestId: String(request.id ?? 'unknown'),
          timestamp: new Date().toISOString(),
        },
      })),
    );
  }
}
