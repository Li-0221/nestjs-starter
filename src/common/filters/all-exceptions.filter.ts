import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { getPostgresErrorCode } from '../../database/postgres-errors.js';

const PG_ERROR_MAP: Record<string, { statusCode: number; error: string; message: string }> = {
  '23505': {
    statusCode: HttpStatus.CONFLICT,
    error: 'Conflict',
    message: 'Resource already exists',
  },
  '22P02': {
    statusCode: HttpStatus.BAD_REQUEST,
    error: 'Bad Request',
    message: 'Invalid input syntax',
  },
  '23503': {
    statusCode: HttpStatus.BAD_REQUEST,
    error: 'Bad Request',
    message: 'Referenced resource does not exist',
  },
};

/**
 * Global Fastify-compatible exception filter normalizing all failures into
 * `{ code, success: false, error, message, data: null, timestamp, path }`.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  constructor(private readonly httpAdapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const { httpAdapter } = this.httpAdapterHost;
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<FastifyRequest>();
    const response = ctx.getResponse();
    const path = httpAdapter.getRequestUrl(request) as string;
    const timestamp = new Date().toISOString();

    const sendError = (
      statusCode: number,
      error: string,
      message: unknown,
      extra: Record<string, unknown> = {},
    ) => {
      httpAdapter.reply(
        response,
        {
          code: statusCode,
          success: false,
          error,
          message,
          data: null,
          ...extra,
          timestamp,
          path,
        },
        statusCode,
      );
    };

    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const rawResponse = exception.getResponse();

      if (typeof rawResponse === 'object' && rawResponse !== null) {
        const {
          message: resMessage,
          error: resError,
          statusCode: _ignoredStatusCode,
          ...extra
        } = rawResponse as Record<string, unknown>;

        sendError(
          statusCode,
          typeof resError === 'string' ? resError : exception.name,
          resMessage ?? exception.message,
          extra,
        );
        return;
      }

      sendError(statusCode, exception.name, rawResponse);
      return;
    }

    const pgCode = getPostgresErrorCode(exception);
    if (pgCode && pgCode in PG_ERROR_MAP) {
      const mapped = PG_ERROR_MAP[pgCode];
      sendError(mapped.statusCode, mapped.error, mapped.message);
      return;
    }

    const fastifyStatus = extractFastifyStatusCode(exception);
    if (fastifyStatus !== undefined && fastifyStatus >= 400 && fastifyStatus < 500) {
      const errObj = exception as { message?: string; code?: string };
      sendError(fastifyStatus, errObj.code ?? 'Bad Request', errObj.message ?? 'Request rejected');
      return;
    }

    this.logger.error(
      `[${request.id}] Unhandled exception on ${request.method} ${path}`,
      exception instanceof Error ? exception.stack : String(exception),
    );

    sendError(HttpStatus.INTERNAL_SERVER_ERROR, 'Internal Server Error', 'Internal server error');
  }
}

function extractFastifyStatusCode(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') {
    return undefined;
  }
  const statusCode = (error as { statusCode?: unknown }).statusCode;
  return typeof statusCode === 'number' ? statusCode : undefined;
}
