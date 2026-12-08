import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  Logger,
  type NestInterceptor,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import type { AuthenticatedRequest } from '../auth/authenticated-request';

/**
 * Structured request logging.
 *
 * The API previously registered an observability module but never emitted a
 * single application log, so a failure in production produced no diagnostic
 * trail at all. Every request is now logged with its method, path, status,
 * duration and - when the request was authenticated - the acting user and
 * tenant.
 *
 * Request and response bodies are deliberately never logged: they carry
 * credentials-adjacent payloads and business data.
 */
@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger(LoggingInterceptor.name);

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();

    const http = context.switchToHttp();
    const request = http.getRequest<AuthenticatedRequest & Request>();
    const response = http.getResponse<Response>();
    const startedAt = Date.now();

    return next.handle().pipe(
      tap({
        next: () => {
          this.logger.log(this.describe(request, response.statusCode, Date.now() - startedAt));
        },
        error: (error: unknown) => {
          const status =
            typeof (error as { status?: number })?.status === 'number'
              ? (error as { status: number }).status
              : 500;
          this.logger.error(
            this.describe(request, status, Date.now() - startedAt),
            error instanceof Error ? error.stack : undefined,
          );
        },
      }),
    );
  }

  private describe(request: AuthenticatedRequest, status: number, durationMs: number): string {
    const userId = request.authUser?.id ?? 'anonymous';
    const tenantId = request.authUser?.email ?? '-';
    return `${request.method} ${request.originalUrl ?? request.url} ${status} ${durationMs}ms user=${userId} email=${tenantId}`;
  }
}
