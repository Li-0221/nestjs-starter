import {
  type CallHandler,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  type NestInterceptor,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { type Observable, tap } from 'rxjs';

/** Logs completed and failed HTTP requests with status code, client IP, and latency. */
@Injectable()
export class HttpLoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const http = context.switchToHttp();
    const request = http.getRequest<FastifyRequest>();
    const reply = http.getResponse<FastifyReply>();
    const startedAt = Date.now();

    const method = request.method;
    const url = request.url;
    const ip = request.ips?.[0] ?? request.ip;

    return next.handle().pipe(
      tap({
        next: () => {
          const durationMs = Date.now() - startedAt;
          const statusCode = reply.statusCode;
          this.logger.log(`${method} ${url} ${statusCode} - ${ip} +${durationMs}ms`);
        },
        error: (err: unknown) => {
          const durationMs = Date.now() - startedAt;
          const statusCode =
            err instanceof HttpException ? err.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
          const summary = `${method} ${url} ${statusCode} - ${ip} +${durationMs}ms`;
          if (statusCode >= 500) {
            this.logger.error(summary);
          } else {
            this.logger.warn(summary);
          }
        },
      }),
    );
  }
}
