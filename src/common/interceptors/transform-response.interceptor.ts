import {
  type CallHandler,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  type NestInterceptor,
  SetMetadata,
  StreamableFile,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyReply } from 'fastify';
import { map, type Observable } from 'rxjs';

export const RAW_RESPONSE_KEY = 'raw_response';

/** Skips global response envelope wrapping on a controller or route handler. */
export const RawResponse = () => SetMetadata(RAW_RESPONSE_KEY, true);

export interface ApiEnvelope<T> {
  code: number;
  success: true;
  message: string;
  data: T;
}

/** Wraps HTTP JSON responses into `{ code, success: true, message: 'OK', data }`. */
@Injectable()
export class TransformResponseInterceptor<T> implements NestInterceptor<T, ApiEnvelope<T> | T> {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler<T>): Observable<ApiEnvelope<T> | T> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const isRaw = this.reflector.getAllAndOverride<boolean>(RAW_RESPONSE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isRaw) {
      return next.handle();
    }

    const reply = context.switchToHttp().getResponse<FastifyReply>();

    return next.handle().pipe(
      map((data) => {
        if (
          reply.sent ||
          reply.statusCode === HttpStatus.NO_CONTENT ||
          data instanceof StreamableFile
        ) {
          return data;
        }
        return {
          code: reply.statusCode,
          success: true,
          message: 'OK',
          data: data === undefined ? (null as T) : data,
        };
      }),
    );
  }
}
