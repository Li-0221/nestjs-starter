import {
  type CallHandler,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  type NestInterceptor,
  StreamableFile,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyReply } from 'fastify';
import { map, type Observable } from 'rxjs';
import { RAW_RESPONSE_KEY } from '../decorators/raw-response.decorator.js';

export interface ApiEnvelope<T> {
  code: number;
  success: true;
  message: string;
  data: T;
}

/** Wraps HTTP JSON responses into `{ code: 200, success: true, message: 'OK', data }`. */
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
        if (reply.statusCode === HttpStatus.NO_CONTENT || data instanceof StreamableFile) {
          return data;
        }
        return {
          code: 200,
          success: true,
          message: 'OK',
          data: data === undefined ? (null as T) : data,
        };
      }),
    );
  }
}
