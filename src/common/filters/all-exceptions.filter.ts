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
 * Global Fastify-compatible exception filter normalizing HttpExceptions,
 * Drizzle/PostgreSQL constraint errors, and unexpected failures.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  constructor(private readonly httpAdapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const { httpAdapter } = this.httpAdapterHost;
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<FastifyRequest>();
    const path = httpAdapter.getRequestUrl(request) as string;
    const timestamp = new Date().toISOString();

    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const rawResponse = exception.getResponse();
      const payload =
        typeof rawResponse === 'object' && rawResponse !== null
          ? {
              statusCode,
              ...rawResponse,
              timestamp,
              path,
            }
          : {
              statusCode,
              error: exception.name,
              message: rawResponse,
              timestamp,
              path,
            };

      httpAdapter.reply(ctx.getResponse(), payload, statusCode);
      return;
    }

    const pgCode = getPostgresErrorCode(exception);
    if (pgCode && pgCode in PG_ERROR_MAP) {
      const mapped = PG_ERROR_MAP[pgCode];
      httpAdapter.reply(
        ctx.getResponse(),
        {
          ...mapped,
          timestamp,
          path,
        },
        mapped.statusCode,
      );
      return;
    }

    // Handle Fastify / multipart errors that expose statusCode (e.g., FST_REQ_FILE_TOO_LARGE -> 413)
    const fastifyStatus = extractFastifyStatusCode(exception);
    if (fastifyStatus !== undefined && fastifyStatus >= 400 && fastifyStatus < 500) {
      const errObj = exception as { message?: string; code?: string };
      httpAdapter.reply(
        ctx.getResponse(),
        {
          statusCode: fastifyStatus,
          error: errObj.code ?? 'Bad Request',
          message: errObj.message ?? 'Request rejected',
          timestamp,
          path,
        },
        fastifyStatus,
      );
      return;
    }

    this.logger.error(
      `Unhandled exception on ${request.method} ${path}`,
      exception instanceof Error ? exception.stack : String(exception),
    );

    httpAdapter.reply(
      ctx.getResponse(),
      {
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        error: 'Internal Server Error',
        message: 'Internal server error',
        timestamp,
        path,
      },
      HttpStatus.INTERNAL_SERVER_ERROR,
    );
  }
}

function extractFastifyStatusCode(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') {
    return undefined;
  }
  const statusCode = (error as { statusCode?: unknown }).statusCode;
  return typeof statusCode === 'number' ? statusCode : undefined;
}
